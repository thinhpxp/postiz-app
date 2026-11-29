import { Injectable, Logger } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { AiRoutineService } from '@gitroom/nestjs-libraries/database/prisma/ai-routines/ai-routine.service';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { PlatformConfigService } from '@gitroom/nestjs-libraries/database/prisma/platform-config/platform.config.service';
import { MastraService } from '@gitroom/nestjs-libraries/chat/mastra.service';
import { sanitizeTimezone } from '@gitroom/nestjs-libraries/chat/timezone.helper';
import { RequestContext } from '@mastra/core/di';

export interface AiRoutineRunInput {
  routineId: string;
  triggeredBy?: 'schedule' | 'manual';
}

@Injectable()
@Activity()
export class AiRoutineActivity {
  private readonly _logger = new Logger(AiRoutineActivity.name);

  constructor(
    private _aiRoutineService: AiRoutineService,
    private _prisma: PrismaService,
    private _integrationService: IntegrationService,
    private _notificationService: NotificationService,
    private _platformConfigService: PlatformConfigService,
    private _mastraService: MastraService
  ) {}

  @ActivityMethod()
  async runAiRoutine(input: AiRoutineRunInput) {
    const routineId = String(input?.routineId || '').trim();
    const triggeredBy: 'schedule' | 'manual' =
      input?.triggeredBy === 'manual' ? 'manual' : 'schedule';

    if (!routineId) {
      return { status: 'skipped', reason: 'missing routineId' };
    }

    const routine = await this._aiRoutineService.getRoutineByIdInternal(
      routineId
    );
    if (!routine || routine.deletedAt || !routine.organization) {
      this._logger.warn(
        `AI Routine ${routineId} not found or deleted; skipping execution.`
      );
      return { status: 'skipped', reason: 'not_found' };
    }

    if (triggeredBy === 'schedule' && !routine.isActive) {
      this._logger.log(
        `AI Routine ${routineId} (${routine.name}) is paused; skipping scheduled trigger.`
      );
      return { status: 'skipped', reason: 'paused' };
    }

    const activeRun = await this._aiRoutineService.findActiveRunningRun(
      routine.id
    );
    if (activeRun) {
      await this._aiRoutineService.createRun({
        routineId: routine.id,
        organizationId: routine.organizationId,
        status: 'skipped',
        triggeredBy,
        summary: 'Bỏ qua lượt chạy do lượt trước đó vẫn đang xử lý.',
        finishedAt: new Date(),
      });
      return { status: 'skipped', reason: 'already_running' };
    }

    const startedAt = new Date();
    const run = await this._aiRoutineService.createRun({
      routineId: routine.id,
      organizationId: routine.organizationId,
      status: 'running',
      triggeredBy,
    });

    await this._aiRoutineService.updateRoutineExecutionState(routine.id, {
      lastRunAt: startedAt,
      lastStatus: 'running',
      lastError: null,
    });

    try {
      await this.syncLatestAiEnv();

      const allIntegrations =
        await this._integrationService.getIntegrationsList(
          routine.organizationId
        );
      const activeIntegrations = allIntegrations.filter((i) => !i.disabled);
      const selectedIds = Array.isArray(routine.integrationIds)
        ? (routine.integrationIds as string[]).filter(Boolean)
        : [];
      const targetIntegrations =
        selectedIds.length > 0
          ? activeIntegrations.filter((i) => selectedIds.includes(i.id))
          : activeIntegrations;

      const timezone = sanitizeTimezone(routine.timezone || 'Asia/Ho_Chi_Minh');

      const requestContext = new RequestContext<any>();
      requestContext.set('organization', JSON.stringify(routine.organization));
      requestContext.set(
        'integrations',
        targetIntegrations.map((i) => ({
          id: i.id,
          name: i.name,
          providerIdentifier: i.providerIdentifier,
        }))
      );
      requestContext.set('ui', 'false');
      requestContext.set('brandProfileId', routine.brandId || 'auto');
      requestContext.set(
        'approvalMode',
        routine.outputMode === 'auto_schedule' ? 'full' : 'auto_draft'
      );
      requestContext.set('routineOutputMode', routine.outputMode);
      requestContext.set('timezone', timezone);

      const frontendBase = (
        process.env.FRONTEND_URL ||
        process.env.MAIN_URL ||
        ''
      ).replace(/\/+$/, '');

      const modeInstruction =
        routine.outputMode === 'notify_only'
          ? 'CHẾ ĐỘ BẮT BUỘC: notify_only — CHỈ nghiên cứu & tóm tắt báo cáo bằng văn bản, TUYỆT ĐỐI KHÔNG gọi tool tạo/sửa/xóa bài.'
          : routine.outputMode === 'draft_only'
          ? 'CHẾ ĐỘ BẮT BUỘC: draft_only — Kiểm tra schema kênh trước khi tạo bài, sau đó CHỈ tạo bài dạng DRAFT (type="draft"). Tuyệt đối không đăng ngay hoặc tự sửa Brand Memory.'
          : 'CHẾ ĐỘ BẮT BUỘC: auto_schedule — Kiểm tra schema kênh và gọi resolveScheduleTimeTool để tính chính xác giờ UTC tương lai trước khi lên lịch bài viết.';

      const targetChannelSummary =
        targetIntegrations.length > 0
          ? targetIntegrations
              .map((c) => `${c.name} (${c.providerIdentifier}, id=${c.id})`)
              .join('; ')
          : 'Không có kênh cụ thể được gán; hãy dùng integrationListTool nếu cần kiểm tra kênh hiện có.';

      const fullPrompt = [
        `Bạn đang chạy tự động ở chế độ nền cho AI Routine: "${routine.name}" (${triggeredBy}).`,
        routine.brand
          ? `Brand Profile chỉ định: "${routine.brand.name}" (slug: "${routine.brand.slug}").`
          : '',
        `Kênh mục tiêu: ${targetChannelSummary}`,
        `Múi giờ chuẩn của routine: ${timezone}.`,
        modeInstruction,
        '',
        '--- YÊU CẦU TÁC VỤ ---',
        routine.prompt,
        '',
        'Hãy trả lời bằng tiếng Việt súc tích (tối đa ~600 từ), nêu rõ kết quả thực tế và các liên kết preview bài viết (nếu có).',
      ]
        .filter(Boolean)
        .join('\n');

      const mastra = await this._mastraService.mastra();
      const postizAgent = mastra.getAgent('postiz');

      const result = await postizAgent.generate(fullPrompt, {
        requestContext,
        maxSteps: 10,
        memory: {
          resource: `routine:${routine.organizationId}`,
          thread: `routine-${routine.id}-${run.id}`,
        },
      });

      const createdPosts = await this._prisma.post.findMany({
        where: {
          organizationId: routine.organizationId,
          createdAt: { gte: startedAt },
          deletedAt: null,
          parentPostId: null,
        },
        select: {
          id: true,
          state: true,
          integrationId: true,
          publishDate: true,
        },
        orderBy: { createdAt: 'asc' },
      });

      const createdPostEntries = createdPosts.map((p) => ({
        postId: p.id,
        state: p.state,
        integrationId: p.integrationId,
        publishDate: p.publishDate,
        previewUrl: frontendBase
          ? `${frontendBase}/p/${p.id}?share=true`
          : `/p/${p.id}?share=true`,
      }));

      const summary =
        (result?.text || '').trim() ||
        (createdPostEntries.length > 0
          ? `Đã hoàn thành và tạo ${createdPostEntries.length} bài viết.`
          : 'Routine đã hoàn thành nhưng không có phản hồi văn bản.');

      await this._aiRoutineService.updateRun(run.id, {
        status: 'success',
        summary,
        createdPostIds: createdPostEntries,
        errorMessage: null,
        finishedAt: new Date(),
      });

      await this._aiRoutineService.updateRoutineExecutionState(routine.id, {
        lastRunAt: startedAt,
        lastStatus: 'success',
        lastError: null,
        ...(routine.scheduleType === 'once' && triggeredBy === 'schedule'
          ? { isActive: false }
          : {}),
      });

      const linksText = createdPostEntries
        .slice(0, 3)
        .map((p) => p.previewUrl)
        .join(' · ');
      const shortSummary = summary.replace(/\s+/g, ' ').slice(0, 220);
      const notifyBody = [
        `AI Routine "${routine.name}" đã chạy xong (${createdPostEntries.length} bài mới).`,
        shortSummary,
        linksText ? `Xem bài: ${linksText}` : '',
      ]
        .filter(Boolean)
        .join(' ');

      await this._notificationService.inAppNotification(
        routine.organizationId,
        `AI Routine: ${routine.name}`,
        notifyBody,
        false,
        false,
        'info'
      );

      return {
        status: 'success',
        runId: run.id,
        createdPosts: createdPostEntries.length,
      };
    } catch (err: any) {
      const errorMsg = String(err?.message || err || 'Unknown routine error');
      this._logger.error(
        `AI Routine ${routine.id} (${routine.name}) failed: ${errorMsg}`,
        err?.stack
      );

      await this._aiRoutineService.updateRun(run.id, {
        status: 'failed',
        errorMessage: errorMsg.slice(0, 2000),
        finishedAt: new Date(),
      });

      await this._aiRoutineService.updateRoutineExecutionState(routine.id, {
        lastRunAt: startedAt,
        lastStatus: 'failed',
        lastError: errorMsg.slice(0, 2000),
        ...(routine.scheduleType === 'once' && triggeredBy === 'schedule'
          ? { isActive: false }
          : {}),
      });

      try {
        await this._notificationService.inAppNotification(
          routine.organizationId,
          `AI Routine lỗi: ${routine.name}`,
          `AI Routine "${routine.name}" gặp lỗi khi chạy: ${errorMsg.slice(0, 180)}`,
          false,
          false,
          'fail'
        );
      } catch (notifyErr) {
        this._logger.warn(
          `Failed to create failure notification for routine ${routine.id}: ${notifyErr}`
        );
      }

      return {
        status: 'failed',
        runId: run.id,
        error: errorMsg,
      };
    }
  }

  private async syncLatestAiEnv() {
    const prevKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '';
    const prevModel = process.env.AI_MODEL || process.env.OPENAI_MODEL || '';
    const prevUrl = process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || '';
    const prevAuth =
      process.env.AI_AUTH_STRATEGY || process.env.OPENAI_AUTH_STRATEGY || '';

    await this._platformConfigService.loadAllConfigsIntoMemory();

    const nextKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '';
    const nextModel = process.env.AI_MODEL || process.env.OPENAI_MODEL || '';
    const nextUrl = process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || '';
    const nextAuth =
      process.env.AI_AUTH_STRATEGY || process.env.OPENAI_AUTH_STRATEGY || '';

    if (
      prevKey !== nextKey ||
      prevModel !== nextModel ||
      prevUrl !== nextUrl ||
      prevAuth !== nextAuth
    ) {
      MastraService.clearCache();
    }
  }
}

