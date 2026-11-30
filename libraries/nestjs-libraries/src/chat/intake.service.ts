import {
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { MediaService } from '@gitroom/nestjs-libraries/database/prisma/media/media.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { PlatformConfigService } from '@gitroom/nestjs-libraries/database/prisma/platform-config/platform.config.service';
import { MastraService } from '@gitroom/nestjs-libraries/chat/mastra.service';
import { redactSecretsText } from '@gitroom/nestjs-libraries/chat/redact.secrets';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { RequestContext } from '@mastra/core/di';
import { normalizeApprovalMode } from '@gitroom/nestjs-libraries/chat/approval.helper';

export interface IntakeBufferedItem {
  channel: 'telegram';
  senderId: string;
  chatId: string;
  text: string;
  telegramFileIds?: string[];
  receivedAt: number;
}

@Injectable()
export class IntakeService implements OnModuleDestroy {
  private readonly _logger = new Logger(IntakeService.name);
  private readonly _timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private _prisma: PrismaService,
    private _mediaService: MediaService,
    private _integrationService: IntegrationService,
    private _notificationService: NotificationService,
    private _platformConfigService: PlatformConfigService,
    private _mastraService: MastraService
  ) {}

  onModuleDestroy() {
    for (const timer of this._timers.values()) {
      clearTimeout(timer);
    }
    this._timers.clear();
  }

  getDebounceSeconds(): number {
    const raw = Number(process.env.TELEGRAM_DEBOUNCE_SECONDS || 6);
    if (!Number.isFinite(raw)) return 6;
    return Math.min(30, Math.max(1, Math.round(raw)));
  }

  parseAllowList(raw?: string): string[] {
    return String(raw || '')
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  verifyTelegramSecret(headerValue?: string): boolean {
    const expected = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    if (!expected) {
      return true;
    }
    const provided = String(headerValue || '').trim();
    if (!provided || provided.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(
      Buffer.from(provided, 'utf8'),
      Buffer.from(expected, 'utf8')
    );
  }

  isTelegramAuthorized(chatId?: string | number, fromId?: string | number): boolean {
    const allowed = this.parseAllowList(process.env.TELEGRAM_ALLOWED_CHAT_IDS);
    if (allowed.length === 0) {
      // Fail closed when allowlist is empty
      return false;
    }
    const candidates = [chatId, fromId]
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
      .map((v) => String(v).trim());
    return candidates.some((c) => allowed.includes(c));
  }

  async resolveOrganizationId(preferredOrgId?: string): Promise<string | null> {
    const trimmed = String(preferredOrgId || '').trim();
    if (trimmed) {
      const org = await this._prisma.organization.findFirst({
        where: { id: trimmed, deletedAt: null },
        select: { id: true },
      });
      if (org) return org.id;
    }
    const firstOrg = await this._prisma.organization.findFirst({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return firstOrg?.id || null;
  }

  async enqueueTelegramUpdate(update: any): Promise<{
    accepted: boolean;
    ignored?: boolean;
    reason?: string;
    chatId?: string;
    debounceSeconds?: number;
  }> {
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!botToken) {
      return { accepted: false, ignored: true, reason: 'telegram_not_configured' };
    }

    const msg = update?.message || update?.edited_message;
    if (!msg || !msg.chat?.id) {
      return { accepted: true, ignored: true, reason: 'non_message_update' };
    }

    const chatId = String(msg.chat.id);
    const fromId = msg.from?.id ? String(msg.from.id) : chatId;

    if (!this.isTelegramAuthorized(chatId, fromId)) {
      this._logger.warn(
        `Rejected unauthorized Telegram intake attempt from chat=${chatId}, user=${fromId}`
      );
      return { accepted: false, reason: 'unauthorized_chat' };
    }

    const orgId = await this.resolveOrganizationId(
      process.env.TELEGRAM_DEFAULT_ORG_ID
    );
    if (!orgId) {
      return { accepted: false, reason: 'no_organization' };
    }

    const text = String(msg.text || msg.caption || '').trim();
    const telegramFileIds: string[] = [];

    if (Array.isArray(msg.photo) && msg.photo.length > 0) {
      const largest = msg.photo[msg.photo.length - 1];
      if (largest?.file_id) {
        telegramFileIds.push(String(largest.file_id));
      }
    }
    if (
      msg.document?.file_id &&
      typeof msg.document?.mime_type === 'string' &&
      (msg.document.mime_type.startsWith('image/') ||
        msg.document.mime_type.startsWith('video/'))
    ) {
      telegramFileIds.push(String(msg.document.file_id));
    }
    if (msg.video?.file_id) {
      telegramFileIds.push(String(msg.video.file_id));
    }

    if (!text && telegramFileIds.length === 0) {
      return { accepted: true, ignored: true, reason: 'empty_message' };
    }

    const item: IntakeBufferedItem = {
      channel: 'telegram',
      senderId: fromId,
      chatId,
      text,
      telegramFileIds,
      receivedAt: Date.now(),
    };

    const debounceSeconds = await this.bufferAndSchedule(orgId, item);
    return {
      accepted: true,
      chatId,
      debounceSeconds,
    };
  }

  private async bufferAndSchedule(
    orgId: string,
    item: IntakeBufferedItem
  ): Promise<number> {
    const sessionKey = `intake:session:${orgId}:tg:${item.chatId}`;
    const debounceKey = `intake:debounce:tg:${item.chatId}`;
    const timerKey = `${orgId}:tg:${item.chatId}`;
    const debounceSeconds = this.getDebounceSeconds();
    const nonce = makeId(12);

    await ioRedis.rpush(sessionKey, JSON.stringify(item));
    await ioRedis.expire(sessionKey, 600);
    await ioRedis.set(
      debounceKey,
      nonce,
      'EX',
      Math.max(20, debounceSeconds + 20)
    );

    const existingTimer = this._timers.get(timerKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      this._timers.delete(timerKey);
      this.flushDebouncedBatch(orgId, item.chatId, nonce).catch((err) => {
        this._logger.error(
          `Failed flushing Telegram intake batch for ${item.chatId}: ${redactSecretsText(
            String(err?.message || err)
          )}`
        );
      });
    }, debounceSeconds * 1000);

    this._timers.set(timerKey, timer);
    return debounceSeconds;
  }

  async flushDebouncedBatch(
    orgId: string,
    chatId: string,
    expectedNonce?: string
  ) {
    const sessionKey = `intake:session:${orgId}:tg:${chatId}`;
    const debounceKey = `intake:debounce:tg:${chatId}`;
    const lockKey = `intake:lock:tg:${chatId}`;
    const timerKey = `${orgId}:tg:${chatId}`;

    if (expectedNonce) {
      const currentNonce = await ioRedis.get(debounceKey);
      if (currentNonce && currentNonce !== expectedNonce) {
        return { skipped: 'superseded' };
      }
    }

    const lockToken = makeId(10);
    const acquired = await ioRedis.set(lockKey, lockToken, 'EX', 180, 'NX');
    if (!acquired) {
      const retryTimer = setTimeout(() => {
        this._timers.delete(timerKey);
        this.flushDebouncedBatch(orgId, chatId).catch(() => {});
      }, 2500);
      this._timers.set(timerKey, retryTimer);
      return { skipped: 'locked' };
    }

    try {
      const rawItems = await ioRedis.lrange(sessionKey, 0, -1);
      if (!rawItems || rawItems.length === 0) {
        return { skipped: 'empty' };
      }
      await ioRedis.ltrim(sessionKey, rawItems.length, -1);

      const items: IntakeBufferedItem[] = rawItems
        .map((s) => {
          try {
            return JSON.parse(s);
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      if (items.length === 0) {
        return { skipped: 'empty_parsed' };
      }

      const combinedText = items
        .map((i) => i.text)
        .filter(Boolean)
        .join('\n\n')
        .trim();

      const uploadedMedia: Array<{ id?: string; path: string }> = [];
      for (const item of items) {
        if (Array.isArray(item.telegramFileIds)) {
          for (const fileId of item.telegramFileIds) {
            const media = await this.downloadTelegramMedia(orgId, fileId);
            if (media) uploadedMedia.push(media);
          }
        }
      }

      await this.syncLatestConfig();

      const org = await this._prisma.organization.findFirst({
        where: { id: orgId, deletedAt: null },
      });
      if (!org) {
        return { skipped: 'org_missing' };
      }

      const allIntegrations =
        await this._integrationService.getIntegrationsList(orgId);
      const activeIntegrations = allIntegrations.filter((i) => !i.disabled);

      const startedAt = new Date();
      const requestContext = new RequestContext<any>();
      requestContext.set('organization', JSON.stringify(org));
      requestContext.set(
        'integrations',
        activeIntegrations.map((i) => ({
          id: i.id,
          name: i.name,
          providerIdentifier: i.providerIdentifier,
        }))
      );
      requestContext.set('ui', 'false');
      requestContext.set('brandProfileId', 'auto');
      requestContext.set(
        'approvalMode',
        normalizeApprovalMode(process.env.AI_APPROVAL_MODE)
      );
      requestContext.set('timezone', 'Asia/Ho_Chi_Minh');

      const frontendBase = (
        process.env.FRONTEND_URL ||
        process.env.MAIN_URL ||
        ''
      ).replace(/\/+$/, '');

      const mediaSection =
        uploadedMedia.length > 0
          ? `Ảnh/Video đã tự động tải lên Postiz Media (sử dụng trực tiếp path sau trong attachments nếu phù hợp):\n${uploadedMedia
              .map((m) => `- ${m.path}`)
              .join('\n')}`
          : 'Không có tệp media đính kèm.';

      const intakePrompt = [
        `Bạn vừa nhận một yêu cầu từ kênh Telegram (đã gom ${items.length} tin nhắn liên tiếp của người dùng).`,
        'Quy tắc thực thi:',
        '- Nếu tin nhắn chứa URL, hãy dùng webBrowseTool để đọc nội dung trang.',
        '- Đọc Brand Memory phù hợp hoặc khớp tên Brand được nhắc tới.',
        '- Kiểm tra integrationSchema cho kênh mục tiêu trước khi tạo bài.',
        '- Mặc định tạo bài ở chế độ DRAFT (type="draft") để người dùng duyệt lại trên Postiz. Chỉ dùng type="schedule" nếu người dùng chỉ định thời gian tương lai cụ thể (và bắt buộc gọi resolveScheduleTimeTool trước).',
        '- Không bao giờ tự ý xóa bài viết cũ hay ghi đè Brand Memory trừ khi được yêu cầu rõ.',
        '',
        '--- NỘI DUNG NGƯỜI DÙNG GỬI ---',
        combinedText ||
          '(Người dùng chỉ gửi hình ảnh/media, hãy tạo bản nháp dựa trên hình ảnh đính kèm và Brand Memory mặc định)',
        '',
        mediaSection,
        '',
        'Hãy tóm tắt ngắn gọn bằng tiếng Việt kết quả đã tạo và đính kèm link xem trước bài viết.',
      ].join('\n');

      let replyText = '';
      try {
        const result = await this.generateWithTransientRetry(
          intakePrompt,
          requestContext,
          orgId,
          chatId
        );

        const createdPosts = await this._prisma.post.findMany({
          where: {
            organizationId: orgId,
            createdAt: { gte: startedAt },
            deletedAt: null,
            parentPostId: null,
          },
          select: {
            id: true,
            state: true,
            publishDate: true,
          },
          orderBy: { createdAt: 'asc' },
        });

        const previewLinks = createdPosts.map((p) =>
          frontendBase
            ? `${frontendBase}/p/${p.id}?share=true`
            : `/p/${p.id}?share=true`
        );

        const aiText = (result?.text || '').trim();
        if (previewLinks.length > 0) {
          replyText = [
            `✅ Postiz AI đã xử lý xong (${createdPosts.length} bài ${createdPosts[0].state}):`,
            ...previewLinks.map((u, i) => `${i + 1}. ${u}`),
            '',
            aiText.slice(0, 500),
          ]
            .filter(Boolean)
            .join('\n');

          await this._notificationService.inAppNotification(
            orgId,
            'Tin nhắn mới từ Telegram',
            `AI đã tạo ${createdPosts.length} bài từ Telegram: ${previewLinks.join(
              ' · '
            )}`,
            false,
            false,
            'info'
          );
        } else {
          replyText = aiText.slice(0, 900) || 'Đã tiếp nhận yêu cầu của bạn.';
        }
      } catch (err: any) {
        const safeErr = redactSecretsText(String(err?.message || err));
        this._logger.error(`Intake AI processing failed: ${safeErr}`);
        replyText = `⚠️ Postiz AI gặp lỗi khi xử lý yêu cầu: ${safeErr.slice(
          0,
          300
        )}`;
      }

      await this.replyTelegram(chatId, replyText);

      return {
        processed: true,
        itemsCount: items.length,
        mediaCount: uploadedMedia.length,
      };
    } finally {
      await ioRedis.del(lockKey).catch(() => {});
    }
  }

  private async generateWithTransientRetry(
    prompt: string,
    requestContext: RequestContext<any>,
    orgId: string,
    chatId: string
  ) {
    const mastra = await this._mastraService.mastra();
    const postizAgent = mastra.getAgent('postiz');

    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await postizAgent.generate(prompt, {
          requestContext,
          maxSteps: 10,
          memory: {
            resource: `intake:${orgId}`,
            thread: `tg-${chatId}-${Date.now()}-${attempt}`,
          },
        });
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        const isTransient =
          err?.statusCode === 503 ||
          err?.status === 503 ||
          /503|unavailable|high demand|overloaded|rate limit/i.test(msg);
        if (isTransient && attempt < maxAttempts) {
          this._logger.warn(
            `Transient LLM error on Telegram intake attempt ${attempt}, retrying in 2s: ${msg.slice(
              0,
              120
            )}`
          );
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
        throw err;
      }
    }
  }

  private async downloadTelegramMedia(
    orgId: string,
    fileId: string
  ): Promise<{ id?: string; path: string } | null> {
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!botToken || !fileId) return null;

    try {
      const infoRes = await fetch(
        `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(
          fileId
        )}`
      );
      if (!infoRes.ok) {
        return null;
      }
      const infoJson: any = await infoRes.json();
      const filePath = infoJson?.result?.file_path;
      if (!infoJson?.ok || !filePath) {
        return null;
      }

      const fileUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;
      const saved = await this._mediaService.uploadFromUrl(orgId, fileUrl);
      return saved?.path ? { id: saved.id, path: saved.path } : null;
    } catch (err: any) {
      this._logger.warn(
        `Failed downloading Telegram file ${fileId}: ${redactSecretsText(
          String(err?.message || err)
        )}`
      );
      return null;
    }
  }

  async replyTelegram(chatId: string, text: string) {
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!botToken || !chatId || !text) return false;

    try {
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: redactSecretsText(text).slice(0, 4000),
            disable_web_page_preview: false,
          }),
        }
      );
      return res.ok;
    } catch (err: any) {
      this._logger.warn(
        `Failed sending Telegram reply: ${redactSecretsText(
          String(err?.message || err)
        )}`
      );
      return false;
    }
  }

  async registerTelegramWebhook(publicBaseUrl: string) {
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!botToken) {
      return { ok: false, description: 'Chưa cấu hình TELEGRAM_BOT_TOKEN.' };
    }
    const base = publicBaseUrl.replace(/\/+$/, '');
    const webhookUrl = `${base}/api/telegram/webhook`;
    const secretToken = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();

    const payload: Record<string, any> = { url: webhookUrl };
    if (secretToken) {
      payload.secret_token = secretToken;
    }

    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/setWebhook`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const data: any = await res.json().catch(() => ({ ok: res.ok }));
    return {
      ...data,
      webhookUrl,
    };
  }

  private async syncLatestConfig() {
    const prevModel = process.env.OPENAI_MODEL || process.env.AI_MODEL || '';
    const prevKey = process.env.OPENAI_API_KEY || process.env.AI_API_KEY || '';
    await this._platformConfigService.loadAllConfigsIntoMemory();
    const nextModel = process.env.OPENAI_MODEL || process.env.AI_MODEL || '';
    const nextKey = process.env.OPENAI_API_KEY || process.env.AI_API_KEY || '';
    if (prevModel !== nextModel || prevKey !== nextKey) {
      MastraService.clearCache();
    }
  }
}
