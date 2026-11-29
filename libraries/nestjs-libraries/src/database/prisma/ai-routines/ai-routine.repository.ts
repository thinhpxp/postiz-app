import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

@Injectable()
export class AiRoutineRepository {
  constructor(
    private _aiRoutine: PrismaRepository<'aiRoutine'>,
    private _aiRoutineRun: PrismaRepository<'aiRoutineRun'>,
    private _brandProfile: PrismaRepository<'brandProfile'>,
    private _integration: PrismaRepository<'integration'>
  ) {}

  listRoutines(organizationId: string) {
    return this._aiRoutine.model.aiRoutine.findMany({
      where: {
        organizationId,
        deletedAt: null,
      },
      include: {
        brand: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  getRoutineById(organizationId: string, id: string) {
    return this._aiRoutine.model.aiRoutine.findFirst({
      where: {
        id,
        organizationId,
        deletedAt: null,
      },
      include: {
        brand: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });
  }

  getRoutineByIdInternal(id: string) {
    return this._aiRoutine.model.aiRoutine.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        brand: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        organization: true,
      },
    });
  }

  findBrandForOrg(organizationId: string, brandId: string) {
    return this._brandProfile.model.brandProfile.findFirst({
      where: { id: brandId, organizationId },
      select: { id: true },
    });
  }

  findIntegrationsForOrg(organizationId: string, ids: string[]) {
    return this._integration.model.integration.findMany({
      where: {
        organizationId,
        deletedAt: null,
        id: { in: ids },
      },
      select: { id: true },
    });
  }

  createRoutine(data: {
    id?: string;
    organizationId: string;
    brandId?: string | null;
    name: string;
    description?: string | null;
    prompt: string;
    scheduleType: string;
    scheduleConfig?: any;
    cronExpression?: string | null;
    timezone: string;
    outputMode: string;
    integrationIds?: any;
    isActive: boolean;
    temporalScheduleId?: string | null;
  }) {
    return this._aiRoutine.model.aiRoutine.create({
      data: {
        ...(data.id ? { id: data.id } : {}),
        organizationId: data.organizationId,
        brandId: data.brandId || null,
        name: data.name,
        description: data.description || null,
        prompt: data.prompt,
        scheduleType: data.scheduleType,
        scheduleConfig: data.scheduleConfig ?? undefined,
        cronExpression: data.cronExpression || null,
        timezone: data.timezone,
        outputMode: data.outputMode,
        integrationIds: data.integrationIds ?? undefined,
        isActive: data.isActive,
        temporalScheduleId: data.temporalScheduleId || null,
      },
      include: {
        brand: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });
  }

  updateRoutine(
    id: string,
    data: {
      brandId?: string | null;
      name?: string;
      description?: string | null;
      prompt?: string;
      scheduleType?: string;
      scheduleConfig?: any;
      cronExpression?: string | null;
      timezone?: string;
      outputMode?: string;
      integrationIds?: any;
      isActive?: boolean;
      temporalScheduleId?: string | null;
      lastRunAt?: Date | null;
      lastStatus?: string | null;
      lastError?: string | null;
    }
  ) {
    return this._aiRoutine.model.aiRoutine.update({
      where: { id },
      data,
      include: {
        brand: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });
  }

  softDeleteRoutine(id: string) {
    return this._aiRoutine.model.aiRoutine.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
      },
    });
  }

  findActiveRunningRun(routineId: string, withinMs = 10 * 60 * 1000) {
    const cutoff = new Date(Date.now() - withinMs);
    return this._aiRoutineRun.model.aiRoutineRun.findFirst({
      where: {
        routineId,
        status: 'running',
        startedAt: { gte: cutoff },
      },
      orderBy: { startedAt: 'desc' },
    });
  }

  createRun(data: {
    routineId: string;
    organizationId: string;
    status: string;
    triggeredBy: string;
    summary?: string | null;
    createdPostIds?: any;
    errorMessage?: string | null;
    finishedAt?: Date | null;
  }) {
    return this._aiRoutineRun.model.aiRoutineRun.create({
      data: {
        routineId: data.routineId,
        organizationId: data.organizationId,
        status: data.status,
        triggeredBy: data.triggeredBy,
        summary: data.summary || null,
        createdPostIds: data.createdPostIds ?? undefined,
        errorMessage: data.errorMessage || null,
        finishedAt: data.finishedAt || null,
      },
    });
  }

  updateRun(
    runId: string,
    data: {
      status: string;
      summary?: string | null;
      createdPostIds?: any;
      errorMessage?: string | null;
      finishedAt: Date;
    }
  ) {
    return this._aiRoutineRun.model.aiRoutineRun.update({
      where: { id: runId },
      data,
    });
  }

  listRuns(organizationId: string, routineId: string, limit = 25) {
    return this._aiRoutineRun.model.aiRoutineRun.findMany({
      where: {
        organizationId,
        routineId,
      },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
  }
}

