import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

@Injectable()
export class BrandMemoryRepository {
  constructor(private _brandMemory: PrismaRepository<'brandMemory'>) {}

  getAllByOrgId(organizationId: string) {
    return this._brandMemory.model.brandMemory.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  getByTopic(organizationId: string, topic: string) {
    return this._brandMemory.model.brandMemory.findUnique({
      where: {
        organizationId_topic: {
          organizationId,
          topic,
        },
      },
    });
  }

  upsertTopic(organizationId: string, topic: string, content: string) {
    return this._brandMemory.model.brandMemory.upsert({
      where: {
        organizationId_topic: {
          organizationId,
          topic,
        },
      },
      update: { content },
      create: {
        organizationId,
        topic,
        content,
      },
    });
  }

  deleteTopic(organizationId: string, topic: string) {
    return this._brandMemory.model.brandMemory.deleteMany({
      where: {
        organizationId,
        topic,
      },
    });
  }
}

