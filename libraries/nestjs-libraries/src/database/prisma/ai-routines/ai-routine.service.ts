import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Connection,
  Month,
  ScheduleClient,
  ScheduleNotFoundError,
  ScheduleOverlapPolicy,
  ScheduleSpec,
} from '@temporalio/client';
import { TypedSearchAttributes } from '@temporalio/common';
import { TemporalService } from 'nestjs-temporal-core';
import { AiRoutineRepository } from '@gitroom/nestjs-libraries/database/prisma/ai-routines/ai-routine.repository';
import {
  AiRoutineScheduleConfig,
  AiRoutineScheduleType,
  CreateAiRoutineDto,
  UpdateAiRoutineDto,
} from '@gitroom/nestjs-libraries/dtos/ai-routines/ai-routine.dto';
import {
  getWallClockParts,
  sanitizeTimezone,
} from '@gitroom/nestjs-libraries/chat/timezone.helper';
import { organizationId as organizationIdSearchAttr } from '@gitroom/nestjs-libraries/temporal/temporal.search.attribute';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';

const TEMPORAL_MONTHS: readonly Month[] = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

const CRON_FIELD_REGEX = /^(\S+\s+){4}\S+$/;

export const AI_ROUTINE_TEMPLATES = [
  {
    key: 'weekly-digest',
    name: 'Bản tin đầu tuần',
    description:
      'Tóm tắt nội dung & tin nổi bật mới nhất theo Brand Memory, tạo sẵn bản nháp (Draft) cho tuần mới.',
    scheduleType: 'weekly' as AiRoutineScheduleType,
    scheduleConfig: { daysOfWeek: [1], hour: 8, minute: 30 },
    outputMode: 'draft_only' as const,
    prompt:
      'Đọc Brand Memory của thương hiệu, kiểm tra các bài đã đăng gần đây (postsListTool) để tránh trùng ý, sau đó soạn 1 bài đăng mở đầu tuần mới hấp dẫn, đúng giọng văn và CTA thương hiệu, lưu ở chế độ DRAFT cho các kênh đã chọn.',
  },
  {
    key: 'content-repurpose',
    name: 'Tái chế bài viết cũ',
    description:
      'Chọn bài đã xuất bản giá trị nhất gần đây và viết lại góc nhìn mới dưới dạng bản nháp.',
    scheduleType: 'weekly' as AiRoutineScheduleType,
    scheduleConfig: { daysOfWeek: [3], hour: 10, minute: 0 },
    outputMode: 'draft_only' as const,
    prompt:
      'Kiểm tra danh sách bài viết đã đăng trong 30 ngày qua bằng postsListTool. Chọn 1 bài có nội dung giàu giá trị nhất (không lặp lại bài vừa tái chế tuần trước) và viết lại theo góc độ thực tiễn hơn, súc tích hơn theo chuẩn Brand Memory, lưu thành DRAFT.',
  },
  {
    key: 'weekly-report',
    name: 'Báo cáo tuần',
    description:
      'Rà soát tổng số bài đã lên lịch/đã đăng/lỗi trong tuần và gửi báo cáo thông báo (không tự tạo bài).',
    scheduleType: 'weekly' as AiRoutineScheduleType,
    scheduleConfig: { daysOfWeek: [5], hour: 17, minute: 0 },
    outputMode: 'notify_only' as const,
    prompt:
      'Kiểm tra danh sách bài viết 7 ngày qua và 7 ngày tới bằng postsListTool. Tóm tắt ngắn gọn: số bài đã đăng, số bài đang chờ đăng, bài lỗi (nếu có) và 2 đề xuất ngắn cho tuần sau. Không tạo hay chỉnh sửa bài viết.',
  },
];

@Injectable()
export class AiRoutineService {
  private readonly _logger = new Logger(AiRoutineService.name);
  private _fallbackConnection: Connection | null = null;

  constructor(
    private _aiRoutineRepo: AiRoutineRepository,
    private _temporalService: TemporalService
  ) {}

  getTemplates() {
    return AI_ROUTINE_TEMPLATES;
  }

  async listRoutines(organizationId: string) {
    return this._aiRoutineRepo.listRoutines(organizationId);
  }

  async getRoutine(organizationId: string, id: string) {
    const routine = await this._aiRoutineRepo.getRoutineById(organizationId, id);
    if (!routine) {
      throw new NotFoundException('Không tìm thấy AI Routine.');
    }
    return routine;
  }

  getRoutineByIdInternal(id: string) {
    return this._aiRoutineRepo.getRoutineByIdInternal(id);
  }

  findActiveRunningRun(routineId: string, withinMs?: number) {
    return this._aiRoutineRepo.findActiveRunningRun(routineId, withinMs);
  }

  createRun(data: Parameters<AiRoutineRepository['createRun']>[0]) {
    return this._aiRoutineRepo.createRun(data);
  }

  updateRun(
    runId: string,
    data: Parameters<AiRoutineRepository['updateRun']>[1]
  ) {
    return this._aiRoutineRepo.updateRun(runId, data);
  }

  updateRoutineExecutionState(
    routineId: string,
    data: {
      lastRunAt?: Date;
      lastStatus?: string;
      lastError?: string | null;
      isActive?: boolean;
    }
  ) {
    return this._aiRoutineRepo.updateRoutine(routineId, data);
  }

  async listRuns(organizationId: string, routineId: string) {
    await this.getRoutine(organizationId, routineId);
    return this._aiRoutineRepo.listRuns(organizationId, routineId, 30);
  }

  async createRoutine(organizationId: string, dto: CreateAiRoutineDto) {
    const brandId = await this.validateBrandId(organizationId, dto.brandId);
    const integrationIds = await this.validateIntegrationIds(
      organizationId,
      dto.integrationIds
    );
    const timezone = sanitizeTimezone(dto.timezone || 'Asia/Ho_Chi_Minh');

    const normalized = this.normalizeSchedule({
      scheduleType: dto.scheduleType,
      scheduleConfig: dto.scheduleConfig,
      cronExpression: dto.cronExpression,
      timezone,
      requireFutureOnce: !!dto.isActive,
    });

    const isActive = Boolean(dto.isActive);
    const temporalScheduleId = `ai-routine-${makeId(10)}`;

    const created = await this._aiRoutineRepo.createRoutine({
      organizationId,
      brandId,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      prompt: dto.prompt.trim(),
      scheduleType: normalized.scheduleType,
      scheduleConfig: normalized.scheduleConfig,
      cronExpression: normalized.cronExpression,
      timezone,
      outputMode: dto.outputMode,
      integrationIds,
      isActive,
      temporalScheduleId,
    });

    try {
      await this.syncTemporalSchedule(created);
    } catch (err: any) {
      if (isActive) {
        await this._aiRoutineRepo.updateRoutine(created.id, {
          isActive: false,
          lastError: err?.message || 'Temporal schedule sync failed',
        });
        throw new BadRequestException(
          `Không thể kích hoạt lịch trên Temporal: ${err?.message || err}`
        );
      }
      this._logger.warn(
        `Created routine ${created.id} (paused) with Temporal sync warning: ${err?.message}`
      );
    }

    return this._aiRoutineRepo.getRoutineById(organizationId, created.id);
  }

  async updateRoutine(
    organizationId: string,
    id: string,
    dto: UpdateAiRoutineDto
  ) {
    const existing = await this.getRoutine(organizationId, id);

    const brandId =
      dto.brandId !== undefined
        ? await this.validateBrandId(organizationId, dto.brandId)
        : existing.brandId;

    const integrationIds =
      dto.integrationIds !== undefined
        ? await this.validateIntegrationIds(organizationId, dto.integrationIds)
        : (existing.integrationIds as string[] | null);

    const timezone = sanitizeTimezone(
      dto.timezone || existing.timezone || 'Asia/Ho_Chi_Minh'
    );

    const nextScheduleType = (dto.scheduleType ||
      existing.scheduleType) as AiRoutineScheduleType;
    const nextScheduleConfig =
      dto.scheduleConfig !== undefined
        ? dto.scheduleConfig || undefined
        : ((existing.scheduleConfig as AiRoutineScheduleConfig | null) ??
          undefined);
    const nextCron =
      dto.cronExpression !== undefined
        ? dto.cronExpression
        : existing.cronExpression;
    const nextActive =
      dto.isActive !== undefined ? dto.isActive : existing.isActive;

    const normalized = this.normalizeSchedule({
      scheduleType: nextScheduleType,
      scheduleConfig: nextScheduleConfig,
      cronExpression: nextCron,
      timezone,
      requireFutureOnce: nextActive,
    });

    const temporalScheduleId =
      existing.temporalScheduleId || `ai-routine-${existing.id}`;

    const updated = await this._aiRoutineRepo.updateRoutine(existing.id, {
      brandId,
      name: dto.name !== undefined ? dto.name.trim() : existing.name,
      description:
        dto.description !== undefined
          ? dto.description?.trim() || null
          : existing.description,
      prompt: dto.prompt !== undefined ? dto.prompt.trim() : existing.prompt,
      scheduleType: normalized.scheduleType,
      scheduleConfig: normalized.scheduleConfig,
      cronExpression: normalized.cronExpression,
      timezone,
      outputMode: dto.outputMode || existing.outputMode,
      integrationIds,
      isActive: nextActive,
      temporalScheduleId,
    });

    try {
      await this.syncTemporalSchedule(updated);
    } catch (err: any) {
      if (nextActive) {
        throw new BadRequestException(
          `Không thể cập nhật lịch Temporal: ${err?.message || err}`
        );
      }
      this._logger.warn(
        `Temporal sync skipped/failed while routine ${updated.id} paused: ${err?.message}`
      );
    }

    return updated;
  }

  async toggleRoutine(organizationId: string, id: string, isActive: boolean) {
    const existing = await this.getRoutine(organizationId, id);

    if (isActive && existing.scheduleType === 'once') {
      const cfg = (existing.scheduleConfig || {}) as AiRoutineScheduleConfig;
      const ts = cfg.runAt ? Date.parse(cfg.runAt) : NaN;
      if (Number.isNaN(ts) || ts <= Date.now() + 30_000) {
        throw new BadRequestException(
          'Lịch chạy 1 lần đã qua thời điểm thực thi. Vui lòng cập nhật thời gian mới trong tương lai trước khi bật.'
        );
      }
    }

    const updated = await this._aiRoutineRepo.updateRoutine(existing.id, {
      isActive,
      temporalScheduleId:
        existing.temporalScheduleId || `ai-routine-${existing.id}`,
    });

    try {
      await this.syncTemporalSchedule(updated);
    } catch (err: any) {
      await this._aiRoutineRepo.updateRoutine(existing.id, {
        isActive: existing.isActive,
      });
      throw new BadRequestException(
        `Không thể đồng bộ trạng thái với Temporal: ${err?.message || err}`
      );
    }

    return updated;
  }

  async runNow(organizationId: string, id: string) {
    const routine = await this.getRoutine(organizationId, id);
    const activeRun = await this._aiRoutineRepo.findActiveRunningRun(routine.id);
    if (activeRun) {
      throw new ConflictException(
        'Routine này đang chạy, vui lòng đợi lượt hiện tại hoàn tất.'
      );
    }

    const rawClient = this._temporalService?.client?.getRawClient();
    const connection = rawClient?.connection || (await this.getOrConnect());
    const namespace = process.env.TEMPORAL_NAMESPACE || 'default';

    const workflowId = `ai-routine-manual-${routine.id}-${Date.now()}`;

    if (rawClient?.workflow) {
      await rawClient.workflow.start('aiRoutineWorkflow', {
        workflowId,
        taskQueue: 'main',
        args: [{ routineId: routine.id, triggeredBy: 'manual' }],
        typedSearchAttributes: new TypedSearchAttributes([
          { key: organizationIdSearchAttr, value: organizationId },
        ]),
      });
    } else {
      const { Client } = await import('@temporalio/client');
      const client = new Client({ connection, namespace });
      await client.workflow.start('aiRoutineWorkflow', {
        workflowId,
        taskQueue: 'main',
        args: [{ routineId: routine.id, triggeredBy: 'manual' }],
        typedSearchAttributes: new TypedSearchAttributes([
          { key: organizationIdSearchAttr, value: organizationId },
        ]),
      });
    }

    return {
      started: true,
      routineId: routine.id,
      workflowId,
    };
  }

  async deleteRoutine(organizationId: string, id: string) {
    const existing = await this.getRoutine(organizationId, id);
    const scheduleId = existing.temporalScheduleId || `ai-routine-${existing.id}`;

    try {
      const scheduleClient = await this.getScheduleClient();
      const handle = scheduleClient.getHandle(scheduleId);
      await handle.delete();
    } catch (err: any) {
      if (!(err instanceof ScheduleNotFoundError)) {
        this._logger.warn(
          `Could not delete Temporal schedule ${scheduleId}: ${err?.message}`
        );
      }
    }

    return this._aiRoutineRepo.softDeleteRoutine(existing.id);
  }

  normalizeSchedule(params: {
    scheduleType: AiRoutineScheduleType;
    scheduleConfig?: AiRoutineScheduleConfig;
    cronExpression?: string | null;
    timezone: string;
    requireFutureOnce?: boolean;
  }): {
    scheduleType: AiRoutineScheduleType;
    scheduleConfig: AiRoutineScheduleConfig;
    cronExpression: string | null;
    spec: ScheduleSpec;
  } {
    const timezone = sanitizeTimezone(params.timezone);
    const cfg = params.scheduleConfig || {};

    if (params.scheduleType === 'interval') {
      const rawHours = Number(cfg.everyHours ?? 24);
      const everyHours = Number.isFinite(rawHours)
        ? Math.max(1, Math.min(168, Math.round(rawHours)))
        : 24;
      return {
        scheduleType: 'interval',
        scheduleConfig: { everyHours },
        cronExpression: null,
        spec: {
          intervals: [{ every: everyHours * 60 * 60 * 1000 }],
          timezone,
        },
      };
    }

    if (params.scheduleType === 'weekly') {
      const rawDays = Array.isArray(cfg.daysOfWeek) ? cfg.daysOfWeek : [1];
      const daysOfWeek = Array.from(
        new Set(
          rawDays
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      ).sort((a, b) => a - b);

      const finalDays = daysOfWeek.length > 0 ? daysOfWeek : [1];
      const hour = this.clampInt(cfg.hour ?? 9, 0, 23);
      const minute = this.clampInt(cfg.minute ?? 0, 0, 59);
      const cronExpression = `${minute} ${hour} * * ${finalDays.join(',')}`;

      return {
        scheduleType: 'weekly',
        scheduleConfig: { daysOfWeek: finalDays, hour, minute },
        cronExpression,
        spec: {
          cronExpressions: [cronExpression],
          timezone,
        },
      };
    }

    if (params.scheduleType === 'cron') {
      const cronExpression = String(params.cronExpression || '').trim();
      if (!CRON_FIELD_REGEX.test(cronExpression)) {
        throw new BadRequestException(
          'Biểu thức Cron phải gồm đúng 5 phần (vd: "0 9 * * 1").'
        );
      }
      return {
        scheduleType: 'cron',
        scheduleConfig: cfg,
        cronExpression,
        spec: {
          cronExpressions: [cronExpression],
          timezone,
        },
      };
    }

    if (params.scheduleType === 'once') {
      const rawRunAt = String(cfg.runAt || '').trim();
      const parsedMs = rawRunAt ? Date.parse(rawRunAt) : NaN;
      if (!rawRunAt || Number.isNaN(parsedMs)) {
        throw new BadRequestException(
          'Thời điểm chạy 1 lần (runAt) không hợp lệ.'
        );
      }
      if (params.requireFutureOnce && parsedMs <= Date.now() + 30_000) {
        throw new BadRequestException(
          'Thời điểm chạy 1 lần phải nằm trong tương lai (tối thiểu sau hiện tại 30 giây).'
        );
      }

      const targetDate = new Date(parsedMs);
      const wall = getWallClockParts(targetDate, timezone);
      const monthEnum = TEMPORAL_MONTHS[wall.month - 1];

      return {
        scheduleType: 'once',
        scheduleConfig: { runAt: targetDate.toISOString() },
        cronExpression: null,
        spec: {
          calendars: [
            {
              year: wall.year,
              month: monthEnum,
              dayOfMonth: wall.day,
              hour: wall.hour,
              minute: wall.minute,
              second: 0,
            },
          ],
          timezone,
        },
      };
    }

    throw new BadRequestException('Loại lịch không hợp lệ.');
  }

  private async syncTemporalSchedule(routine: {
    id: string;
    organizationId: string;
    scheduleType: string;
    scheduleConfig: any;
    cronExpression: string | null;
    timezone: string;
    isActive: boolean;
    temporalScheduleId: string | null;
  }) {
    const scheduleId = routine.temporalScheduleId || `ai-routine-${routine.id}`;
    const normalized = this.normalizeSchedule({
      scheduleType: routine.scheduleType as AiRoutineScheduleType,
      scheduleConfig: (routine.scheduleConfig || undefined) as
        | AiRoutineScheduleConfig
        | undefined,
      cronExpression: routine.cronExpression,
      timezone: routine.timezone,
      requireFutureOnce: routine.isActive,
    });

    const scheduleClient = await this.getScheduleClient();
    const action = {
      type: 'startWorkflow' as const,
      workflowType: 'aiRoutineWorkflow',
      taskQueue: 'main',
      workflowId: `ai-routine-exec-${routine.id}`,
      args: [{ routineId: routine.id, triggeredBy: 'schedule' }],
      typedSearchAttributes: new TypedSearchAttributes([
        { key: organizationIdSearchAttr, value: routine.organizationId },
      ]),
    };
    const policies = {
      overlap: ScheduleOverlapPolicy.SKIP,
      catchupWindow: '15m' as const,
      pauseOnFailure: false,
    };
    const state = {
      paused: !routine.isActive,
      note: routine.isActive
        ? 'Active via Postiz AI Routines'
        : 'Paused via Postiz AI Routines',
      ...(routine.scheduleType === 'once' ? { remainingActions: 1 } : {}),
    };

    try {
      const handle = scheduleClient.getHandle(scheduleId);
      await handle.describe();
      await handle.update(() => ({
        spec: normalized.spec,
        action,
        policies,
        state,
      }));
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (
        err instanceof ScheduleNotFoundError ||
        err?.name === 'ScheduleNotFoundError' ||
        err?.code === 5 ||
        msg.includes('not found') ||
        msg.includes('sql: no rows')
      ) {
        await scheduleClient.create({
          scheduleId,
          spec: normalized.spec,
          action,
          policies,
          state,
          typedSearchAttributes: new TypedSearchAttributes([
            { key: organizationIdSearchAttr, value: routine.organizationId },
          ]),
        });
      } else {
        throw err;
      }
    }
  }

  private async getScheduleClient(): Promise<ScheduleClient> {
    const connection =
      this._temporalService?.client?.getRawClient()?.connection ||
      (await this.getOrConnect());
    return new ScheduleClient({
      connection,
      namespace: process.env.TEMPORAL_NAMESPACE || 'default',
    });
  }

  private async getOrConnect(): Promise<Connection> {
    if (this._fallbackConnection) {
      return this._fallbackConnection;
    }
    this._fallbackConnection = await Connection.connect({
      address: process.env.TEMPORAL_ADDRESS || 'localhost:7233',
      ...(process.env.TEMPORAL_TLS === 'true' ? { tls: true } : {}),
      ...(process.env.TEMPORAL_API_KEY
        ? { apiKey: process.env.TEMPORAL_API_KEY }
        : {}),
    });
    return this._fallbackConnection;
  }

  private async validateBrandId(
    organizationId: string,
    brandId?: string | null
  ): Promise<string | null> {
    const cleaned = (brandId || '').trim();
    if (!cleaned || cleaned === 'auto' || cleaned === 'none') {
      return null;
    }
    const brand = await this._aiRoutineRepo.findBrandForOrg(
      organizationId,
      cleaned
    );
    if (!brand) {
      throw new BadRequestException(
        'Brand Profile được chọn không tồn tại trong workspace này.'
      );
    }
    return brand.id;
  }

  private async validateIntegrationIds(
    organizationId: string,
    ids?: string[]
  ): Promise<string[]> {
    if (!Array.isArray(ids) || ids.length === 0) {
      return [];
    }
    const cleanIds = Array.from(
      new Set(ids.map((i) => String(i || '').trim()).filter(Boolean))
    );
    if (cleanIds.length === 0) {
      return [];
    }
    const found = await this._aiRoutineRepo.findIntegrationsForOrg(
      organizationId,
      cleanIds
    );
    return found.map((item) => item.id);
  }

  private clampInt(value: number, min: number, max: number): number {
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) return min;
    return Math.min(max, Math.max(min, num));
  }
}
