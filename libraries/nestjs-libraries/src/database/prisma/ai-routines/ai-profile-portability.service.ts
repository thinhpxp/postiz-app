import { BadRequestException, Injectable } from '@nestjs/common';
import YAML from 'yaml';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { BrandMemoryService } from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.service';
import { AiRoutineService } from '@gitroom/nestjs-libraries/database/prisma/ai-routines/ai-routine.service';
import { normalizeApprovalMode } from '@gitroom/nestjs-libraries/chat/approval.helper';
import {
  redactSecrets,
  redactSecretsText,
} from '@gitroom/nestjs-libraries/chat/redact.secrets';
import { sanitizeTimezone } from '@gitroom/nestjs-libraries/chat/timezone.helper';

const MAX_IMPORT_BYTES = 512 * 1024;
const MAX_IMPORT_BRANDS = 20;
const MAX_IMPORT_TOPICS_PER_BRAND = 30;
const MAX_IMPORT_ROUTINES = 50;

export interface ExportedAiProfile {
  version: number;
  exportedAt: string;
  workspaceName: string;
  aiPreferences: {
    model: string;
    approvalMode: 'ask' | 'auto_draft' | 'full';
  };
  brands: Array<{
    slug: string;
    name: string;
    description?: string | null;
    isDefault: boolean;
    topics: Array<{
      topic: string;
      title?: string | null;
      content: string;
    }>;
  }>;
  routines: Array<{
    name: string;
    description?: string | null;
    prompt: string;
    brandSlug?: string | null;
    scheduleType: string;
    scheduleConfig?: any;
    cronExpression?: string | null;
    timezone: string;
    outputMode: string;
    isActive: false;
  }>;
}

@Injectable()
export class AiProfilePortabilityService {
  constructor(
    private _prisma: PrismaService,
    private _brandMemoryService: BrandMemoryService,
    private _aiRoutineService: AiRoutineService
  ) {}

  async exportProfile(organizationId: string): Promise<{
    filename: string;
    markdown: string;
    stats: { brands: number; topics: number; routines: number };
  }> {
    const org = await this._prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { id: true, name: true },
    });

    const brands = await this._brandMemoryService.listBrands(organizationId);
    const routines = await this._aiRoutineService.listRoutines(organizationId);

    // Strictly allowlisted preferences — zero API keys, zero URLs with credentials, zero webhook tokens.
    const model = (
      process.env.AI_MODEL ||
      process.env.OPENAI_MODEL ||
      'gpt-4.1'
    ).trim();
    const approvalMode = normalizeApprovalMode(process.env.AI_APPROVAL_MODE);

    const payload: ExportedAiProfile = {
      version: 1,
      exportedAt: new Date().toISOString(),
      workspaceName: redactSecretsText(org?.name || 'Postiz Workspace'),
      aiPreferences: {
        model,
        approvalMode,
      },
      brands: brands.map((b) => ({
        slug: b.slug,
        name: redactSecretsText(b.name),
        description: b.description ? redactSecretsText(b.description) : undefined,
        isDefault: Boolean(b.isDefault),
        topics: (b.memories || [])
          .filter((m) => m.content && m.content.trim().length > 0)
          .map((m) => ({
            topic: m.topic,
            title: m.title ? redactSecretsText(m.title) : undefined,
            content: redactSecretsText(m.content),
          })),
      })),
      routines: routines.map((r) => ({
        name: redactSecretsText(r.name),
        description: r.description ? redactSecretsText(r.description) : undefined,
        prompt: redactSecretsText(r.prompt),
        brandSlug: r.brand?.slug || undefined,
        scheduleType: r.scheduleType,
        scheduleConfig: r.scheduleConfig ?? undefined,
        cronExpression: r.cronExpression || undefined,
        timezone: sanitizeTimezone(r.timezone),
        outputMode: r.outputMode,
        // Never export active temporal schedules as auto-enabled.
        isActive: false,
      })),
    };

    const frontmatter = YAML.stringify(payload, { lineWidth: 100 }).trim();

    const bodySections: string[] = [
      `# Postiz AI Profile — ${payload.workspaceName}`,
      '',
      `> Exported at \`${payload.exportedAt}\` · Model: \`${payload.aiPreferences.model}\` · Approval mode: \`${payload.aiPreferences.approvalMode}\``,
      '> Security note: API keys, integration tokens, Telegram/Zalo credentials, and webhook secrets are NEVER exported.',
      '',
      `## Brand Profiles (${payload.brands.length})`,
    ];

    for (const b of payload.brands) {
      bodySections.push(`### ${b.name} (\`${b.slug}\`)${b.isDefault ? ' [Default]' : ''}`);
      if (b.description) bodySections.push(b.description);
      for (const topic of b.topics) {
        bodySections.push(`- **${topic.title || topic.topic}** (\`${topic.topic}\`)`);
      }
      bodySections.push('');
    }

    bodySections.push(`## AI Routines (${payload.routines.length})`);
    for (const r of payload.routines) {
      bodySections.push(
        `- **${r.name}** · \`${r.scheduleType}\` · \`${r.outputMode}\` · \`${r.timezone}\` (imported paused by default)`
      );
    }

    const rawMarkdown = `---\n${frontmatter}\n---\n\n${bodySections.join('\n')}\n`;
    const safeMarkdown = redactSecrets(rawMarkdown).redactedText;
    const totalTopics = payload.brands.reduce(
      (sum, b) => sum + b.topics.length,
      0
    );

    const safeSlug = (org?.name || 'workspace')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'workspace';

    return {
      filename: `postiz-ai-profile-${safeSlug}.md`,
      markdown: safeMarkdown,
      stats: {
        brands: payload.brands.length,
        topics: totalTopics,
        routines: payload.routines.length,
      },
    };
  }

  async importProfile(organizationId: string, markdown: string) {
    const raw = String(markdown || '');
    if (!raw.trim()) {
      throw new BadRequestException('Nội dung file hồ sơ (.md) trống.');
    }
    if (Buffer.byteLength(raw, 'utf8') > MAX_IMPORT_BYTES) {
      throw new BadRequestException(
        'File hồ sơ quá lớn (giới hạn 512 KB).'
      );
    }

    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) {
      throw new BadRequestException(
        'Định dạng không hợp lệ: thiếu YAML frontmatter "--- ... ---" ở đầu file.'
      );
    }

    let parsed: any;
    try {
      parsed = YAML.parse(match[1], { maxAliasCount: 25 });
    } catch (err: any) {
      throw new BadRequestException(
        `Lỗi cú pháp YAML frontmatter: ${err?.message || 'invalid YAML'}`
      );
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new BadRequestException('Dữ liệu YAML frontmatter không hợp lệ.');
    }

    const incomingBrands = Array.isArray(parsed.brands) ? parsed.brands : [];
    const incomingRoutines = Array.isArray(parsed.routines)
      ? parsed.routines
      : [];

    if (incomingBrands.length > MAX_IMPORT_BRANDS) {
      throw new BadRequestException(
        `Quá nhiều Brand Profile trong file (tối đa ${MAX_IMPORT_BRANDS}).`
      );
    }
    if (incomingRoutines.length > MAX_IMPORT_ROUTINES) {
      throw new BadRequestException(
        `Quá nhiều AI Routine trong file (tối đa ${MAX_IMPORT_ROUTINES}).`
      );
    }

    const existingBrands = await this._brandMemoryService.listBrands(
      organizationId
    );
    const brandBySlug = new Map(existingBrands.map((b) => [b.slug, b]));

    let brandsCreated = 0;
    let brandsUpdated = 0;
    let topicsSaved = 0;
    let routinesImported = 0;
    let skippedRoutines = 0;

    for (const rawBrand of incomingBrands) {
      if (!rawBrand || typeof rawBrand !== 'object') continue;
      const name = redactSecretsText(String(rawBrand.name || '')).trim();
      const rawSlug = String(rawBrand.slug || name || '').trim();
      if (!name || !rawSlug) continue;

      const normalizedSlug = this._brandMemoryService.normalizeSlug(
        rawSlug
      );
      let targetBrand = brandBySlug.get(normalizedSlug);

      const safeDesc = rawBrand.description
        ? redactSecretsText(String(rawBrand.description)).trim()
        : undefined;

      if (!targetBrand) {
        const created = await this._brandMemoryService.createBrand(
          organizationId,
          {
            name,
            slug: normalizedSlug,
            description: safeDesc,
            isDefault:
              existingBrands.length === 0 ? Boolean(rawBrand.isDefault) : false,
          }
        );
        targetBrand = { ...created, memories: [] } as any;
        brandBySlug.set(created.slug, targetBrand!);
        brandsCreated++;
      } else {
        await this._brandMemoryService.updateBrand(
          organizationId,
          targetBrand.id,
          {
            name,
            description: safeDesc,
          }
        );
        brandsUpdated++;
      }

      const rawTopics = Array.isArray(rawBrand.topics)
        ? rawBrand.topics.slice(0, MAX_IMPORT_TOPICS_PER_BRAND)
        : [];
      for (const rawTopic of rawTopics) {
        if (!rawTopic || typeof rawTopic !== 'object') continue;
        const topicKey = String(rawTopic.topic || '').trim();
        const content = redactSecretsText(String(rawTopic.content || '')).trim();
        if (!topicKey || !content) continue;
        const title = rawTopic.title
          ? redactSecretsText(String(rawTopic.title)).trim()
          : undefined;

        await this._brandMemoryService.upsertTopic(
          organizationId,
          targetBrand!.id,
          topicKey,
          content,
          'replace',
          title
        );
        topicsSaved++;
      }
    }

    const existingRoutines = await this._aiRoutineService.listRoutines(
      organizationId
    );
    const existingRoutineNames = new Set(
      existingRoutines.map((r) => r.name.trim().toLowerCase())
    );

    const allowedScheduleTypes = new Set(['interval', 'weekly', 'cron', 'once']);
    const allowedOutputModes = new Set([
      'draft_only',
      'notify_only',
      'auto_schedule',
    ]);

    for (const rawRoutine of incomingRoutines) {
      if (!rawRoutine || typeof rawRoutine !== 'object') {
        skippedRoutines++;
        continue;
      }

      const name = redactSecretsText(String(rawRoutine.name || '')).trim();
      const prompt = redactSecretsText(String(rawRoutine.prompt || '')).trim();
      if (name.length < 2 || prompt.length < 5) {
        skippedRoutines++;
        continue;
      }

      if (existingRoutineNames.has(name.toLowerCase())) {
        skippedRoutines++;
        continue;
      }

      const scheduleType = allowedScheduleTypes.has(rawRoutine.scheduleType)
        ? rawRoutine.scheduleType
        : 'weekly';
      const outputMode = allowedOutputModes.has(rawRoutine.outputMode)
        ? rawRoutine.outputMode
        : 'draft_only';
      const timezone = sanitizeTimezone(rawRoutine.timezone || 'Asia/Ho_Chi_Minh');

      const matchedBrand = rawRoutine.brandSlug
        ? brandBySlug.get(
            this._brandMemoryService.normalizeSlug(
              String(rawRoutine.brandSlug)
            )
          )
        : undefined;

      try {
        await this._aiRoutineService.createRoutine(organizationId, {
          name: name.slice(0, 120),
          description: rawRoutine.description
            ? redactSecretsText(String(rawRoutine.description)).slice(0, 500)
            : undefined,
          prompt: prompt.slice(0, 6000),
          brandId: matchedBrand?.id || null,
          scheduleType,
          scheduleConfig:
            rawRoutine.scheduleConfig && typeof rawRoutine.scheduleConfig === 'object'
              ? rawRoutine.scheduleConfig
              : undefined,
          cronExpression: rawRoutine.cronExpression
            ? String(rawRoutine.cronExpression).slice(0, 120)
            : undefined,
          timezone,
          outputMode,
          integrationIds: [],
          // Hard fail-closed requirement: imported routines MUST stay paused initially.
          isActive: false,
        });
        existingRoutineNames.add(name.toLowerCase());
        routinesImported++;
      } catch {
        skippedRoutines++;
      }
    }

    return {
      success: true,
      brandsCreated,
      brandsUpdated,
      topicsSaved,
      routinesImported,
      skippedRoutines,
    };
  }
}

