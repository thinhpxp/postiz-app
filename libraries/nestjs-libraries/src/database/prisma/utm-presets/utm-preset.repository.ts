import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { UtmPresetDto } from '@gitroom/nestjs-libraries/dtos/utm-preset/utm-preset.dto';

@Injectable()
export class UtmPresetRepository {
  constructor(private _utmPresets: PrismaRepository<'utmPresets'>) {}

  getPresetsByOrgId(orgId: string) {
    return this._utmPresets.model.utmPresets.findMany({
      where: { organizationId: orgId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  getPresetByChannel(orgId: string, channelId: string) {
    return this._utmPresets.model.utmPresets.findFirst({
      where: { organizationId: orgId, channelId, deletedAt: null },
    });
  }

  getDefaultPreset(orgId: string) {
    return this._utmPresets.model.utmPresets.findFirst({
      where: { organizationId: orgId, isDefault: true, deletedAt: null },
    });
  }

  async createOrUpdatePreset(
    orgId: string,
    preset: UtmPresetDto,
    id?: string
  ) {
    const values = {
      organizationId: orgId,
      name: preset.name,
      channelId: preset.channelId || null,
      utmSource: preset.utmSource,
      utmMedium: preset.utmMedium,
      utmCampaignDefault: preset.utmCampaignDefault || null,
      isDefault: !!preset.isDefault,
    };

    const { id: updatedId } = await this._utmPresets.model.utmPresets.upsert({
      where: { id: id || uuidv4(), organizationId: orgId },
      update: values,
      create: values,
    });

    if (values.isDefault) {
      await this._utmPresets.model.utmPresets.updateMany({
        where: { organizationId: orgId, id: { not: updatedId } },
        data: { isDefault: false },
      });
    }

    return { id: updatedId };
  }

  deletePreset(orgId: string, id: string) {
    return this._utmPresets.model.utmPresets.update({
      where: { id, organizationId: orgId },
      data: { deletedAt: new Date() },
    });
  }
}
