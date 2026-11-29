import { Injectable, Logger } from '@nestjs/common';
import dns from 'node:dns/promises';
import net from 'node:net';
import { URL } from 'node:url';
import { BaseBrowserBot } from '@gitroom/nestjs-libraries/integrations/social/browser-bot/base-browser.bot';
import { isBlockedIp } from '@gitroom/nestjs-libraries/dtos/webhooks/webhook.url.validator';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';

export interface WebBrowseResult {
  url?: string;
  title?: string;
  description?: string;
  image?: string;
  content?: string;
  truncated?: boolean;
  error?: string;
}

const BROWSERLESS_LOCK_KEY = 'browserless:lock';
const BROWSERLESS_LOCK_TTL_SECONDS = 20;
const PAGE_GOTO_TIMEOUT_MS = 15000;
const SPA_HYDRATION_WAIT_MS = 2500;
const MAX_CONTENT_CHARS = 8000;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'browserless',
  'postiz-browserless',
  'postiz-postgres',
  'postiz-redis',
  'postiz',
  'temporal',
  'postgres',
  'redis',
  'metadata.google.internal',
  'metadata',
]);

@Injectable()
export class WebReaderService extends BaseBrowserBot {
  private readonly logger = new Logger(WebReaderService.name);

  /**
   * Validate that a URL is public HTTP(S) and does not resolve to private,
   * loopback, link-local, or internal Docker host addresses (SSRF protection).
   */
  async assertPublicHttpUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      throw new Error('URL không hợp lệ.');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Giao thức "${parsed.protocol}" không được hỗ trợ; chỉ cho phép http:// hoặc https://.`);
    }

    if (!parsed.hostname) {
      throw new Error('URL thiếu tên miền.');
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.internal')
    ) {
      throw new Error(`Bị chặn bởi SSRF guard: không thể truy cập host nội bộ (${hostname}).`);
    }

    if (net.isIP(hostname)) {
      if (isBlockedIp(hostname)) {
        throw new Error(`Bị chặn bởi SSRF guard: địa chỉ IP nội bộ/riêng tư (${hostname}).`);
      }
      return parsed;
    }

    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch {
      throw new Error(`Không thể phân giải DNS cho tên miền "${hostname}".`);
    }

    if (!records.length) {
      throw new Error(`Không tìm thấy bản ghi DNS cho "${hostname}".`);
    }

    for (const record of records) {
      if (isBlockedIp(record.address)) {
        throw new Error(
          `Bị chặn bởi SSRF guard: "${hostname}" phân giải về địa chỉ nội bộ (${record.address}).`
        );
      }
    }

    return parsed;
  }

  private async isBrowserlessIdle(): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const httpWsUrl = this.wsUrl
        .replace(/^wss:/, 'https:')
        .replace(/^ws:/, 'http:');
      const parsed = new URL(httpWsUrl);
      const pressureUrl = `${parsed.origin}/pressure${parsed.search}`;
      const res = await fetch(pressureUrl, { signal: controller.signal });
      if (!res.ok) {
        return true; // If /pressure isn't exposed on custom setup, rely on Redis lock
      }
      const data: any = await res.json();
      const pressure = data?.pressure;
      if (!pressure) return true;
      return Boolean(
        pressure.isAvailable &&
          (pressure.running ?? 0) === 0 &&
          (pressure.queued ?? 0) === 0
      );
    } catch {
      return true;
    } finally {
      clearTimeout(timer);
    }
  }

  private async releaseLock(lockToken: string): Promise<void> {
    try {
      if (typeof (ioRedis as any).eval === 'function') {
        await (ioRedis as any).eval(
          "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
          1,
          BROWSERLESS_LOCK_KEY,
          lockToken
        );
      } else {
        const current = await ioRedis.get(BROWSERLESS_LOCK_KEY);
        if (current === lockToken) {
          await ioRedis.del(BROWSERLESS_LOCK_KEY);
        }
      }
    } catch {
      // Non-fatal: TTL (20s) will expire lock automatically
    }
  }

  async browse(rawUrl: string): Promise<WebBrowseResult> {
    let targetUrl: URL;
    try {
      targetUrl = await this.assertPublicHttpUrl(rawUrl);
    } catch (err: any) {
      return {
        error: err?.message || 'URL bị chặn bởi chính sách bảo mật SSRF.',
      };
    }

    const lockToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const acquired = await ioRedis.set(
      BROWSERLESS_LOCK_KEY,
      lockToken,
      'EX',
      BROWSERLESS_LOCK_TTL_SECONDS,
      'NX'
    );

    if (!acquired) {
      return {
        error:
          'browser_busy: Trình duyệt dùng chung (postiz-browserless) đang bận tác vụ khác. Vui lòng thử lại sau vài giây.',
      };
    }

    let browser: any = null;
    let page: any = null;

    try {
      const idle = await this.isBrowserlessIdle();
      if (!idle) {
        return {
          error:
            'browser_busy: postiz-browserless đang xử lý phiên đăng bài hoặc duyệt web khác (CONCURRENT=1). Vui lòng thử lại sau vài giây.',
        };
      }

      browser = await this.getBrowser();
      page = await this.createStealthPage(browser, []);

      let ssrfBlockedMessage: string | null = null;

      await page.setRequestInterception(true);
      page.on('request', async (req: any) => {
        try {
          const resourceType = req.resourceType();
          if (['image', 'media', 'font'].includes(resourceType)) {
            await req.abort();
            return;
          }

          if (req.isNavigationRequest()) {
            try {
              await this.assertPublicHttpUrl(req.url());
            } catch (ssrfErr: any) {
              ssrfBlockedMessage =
                ssrfErr?.message || 'Chuyển hướng tới địa chỉ nội bộ bị chặn (SSRF).';
              await req.abort('accessdenied');
              return;
            }
          }

          await req.continue();
        } catch {
          // Ignore errors caused by page closing during in-flight requests
        }
      });

      await page.goto(targetUrl.toString(), {
        waitUntil: 'domcontentloaded',
        timeout: PAGE_GOTO_TIMEOUT_MS,
      });

      if (ssrfBlockedMessage) {
        return { error: ssrfBlockedMessage };
      }

      // Allow SPA frameworks (Next.js/React/Vue) a short window to hydrate body text
      await page
        .waitForFunction(
          () => (document.body?.innerText || '').trim().length > 200,
          { timeout: SPA_HYDRATION_WAIT_MS }
        )
        .catch(() => {});

      const extracted = await page.evaluate((maxChars: number) => {
        const getMeta = (selector: string) =>
          document.querySelector(selector)?.getAttribute('content')?.trim() || '';

        const title =
          document.title?.trim() ||
          getMeta('meta[property="og:title"]') ||
          getMeta('meta[name="twitter:title"]');

        const description =
          getMeta('meta[name="description"]') ||
          getMeta('meta[property="og:description"]') ||
          getMeta('meta[name="twitter:description"]');

        const image =
          getMeta('meta[property="og:image"]') ||
          getMeta('meta[name="twitter:image"]') ||
          undefined;

        const noiseSelectors = [
          'script',
          'style',
          'noscript',
          'iframe',
          'svg',
          'nav',
          'footer',
          'aside',
          '[role="navigation"]',
          '[role="banner"]',
          '[role="contentinfo"]',
        ];
        document.querySelectorAll(noiseSelectors.join(',')).forEach((el) => el.remove());

        const mainRoot =
          document.querySelector('article') ||
          document.querySelector('main') ||
          document.body;

        const rawText = (mainRoot as HTMLElement | null)?.innerText || '';
        const cleaned = rawText
          .replace(/\r\n/g, '\n')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        const truncated = cleaned.length > maxChars;
        const content = truncated ? cleaned.slice(0, maxChars) : cleaned;

        return {
          url: window.location.href,
          title,
          description,
          image,
          content,
          truncated,
        };
      }, MAX_CONTENT_CHARS);

      return extracted;
    } catch (err: any) {
      this.logger.warn(`Failed to browse URL ${rawUrl}: ${err?.message || err}`);
      return {
        error: `Không thể đọc trang web (${rawUrl}): ${err?.message || 'Lỗi không xác định'}`,
      };
    } finally {
      if (page) {
        await page.close().catch(() => {});
      }
      if (browser) {
        // Remote CDP connection to browserless: disconnect only, NEVER call browser.close()
        await browser.disconnect().catch(() => {});
      }
      await this.releaseLock(lockToken);
    }
  }
}

