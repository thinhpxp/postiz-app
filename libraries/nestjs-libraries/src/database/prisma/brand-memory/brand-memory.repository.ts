import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

@Injectable()
export class BrandMemoryRepository {
  constructor(
    private _brandProfile: PrismaRepository<'brandProfile'>,
    private _brandMemory: PrismaRepository<'brandMemory'>
  ) {}

  getBrandsWithMemories(organizationId: string) {
    return this._brandProfile.model.brandProfile.findMany({
      where: { organizationId },
      include: {
        memories: {
          orderBy: { updatedAt: 'desc' },
        },
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  getBrandById(organizationId: string, brandId: string) {
    return this._brandProfile.model.brandProfile.findFirst({
      where: { id: brandId, organizationId },
      include: { memories: true },
    });
  }

  getBrandBySlug(organizationId: string, slug: string) {
    return this._brandProfile.model.brandProfile.findUnique({
      where: {
        organizationId_slug: {
          organizationId,
          slug,
        },
      },
      include: { memories: true },
    });
  }

  async createBrand(
    organizationId: string,
    data: {
      slug: string;
      name: string;
      description?: string;
      isDefault?: boolean;
      integrationIds?: string[];
    }
  ) {
    if (data.isDefault) {
      await this._brandProfile.model.brandProfile.updateMany({
        where: { organizationId },
        data: { isDefault: false },
      });
    }

    return this._brandProfile.model.brandProfile.create({
      data: {
        organizationId,
        slug: data.slug,
        name: data.name,
        description: data.description || null,
        isDefault: !!data.isDefault,
        integrationIds: data.integrationIds || [],
      },
      include: { memories: true },
    });
  }

  async updateBrand(
    organizationId: string,
    brandId: string,
    data: {
      name?: string;
      description?: string;
      isDefault?: boolean;
      integrationIds?: string[];
    }
  ) {
    if (data.isDefault) {
      await this._brandProfile.model.brandProfile.updateMany({
        where: { organizationId, id: { not: brandId } },
        data: { isDefault: false },
      });
    }

    return this._brandProfile.model.brandProfile.update({
      where: { id: brandId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
        ...(data.integrationIds !== undefined
          ? { integrationIds: data.integrationIds }
          : {}),
      },
      include: { memories: true },
    });
  }

  deleteBrand(organizationId: string, brandId: string) {
    return this._brandProfile.model.brandProfile.deleteMany({
      where: { id: brandId, organizationId },
    });
  }

  getByBrandAndTopic(brandId: string, topic: string) {
    return this._brandMemory.model.brandMemory.findUnique({
      where: {
        brandId_topic: {
          brandId,
          topic,
        },
      },
    });
  }

  upsertTopic(
    organizationId: string,
    brandId: string,
    topic: string,
    content: string,
    title?: string
  ) {
    return this._brandMemory.model.brandMemory.upsert({
      where: {
        brandId_topic: {
          brandId,
          topic,
        },
      },
      update: {
        content,
        ...(title !== undefined ? { title: title || null } : {}),
      },
      create: {
        organizationId,
        brandId,
        topic,
        title: title || null,
        content,
      },
    });
  }

  deleteTopic(organizationId: string, brandId: string, topic: string) {
    return this._brandMemory.model.brandMemory.deleteMany({
      where: {
        organizationId,
        brandId,
        topic,
      },
    });
  }
}
