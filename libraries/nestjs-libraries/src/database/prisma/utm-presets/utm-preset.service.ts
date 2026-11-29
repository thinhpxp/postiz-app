import { Injectable } from '@nestjs/common';
import { UtmPresetRepository } from '@gitroom/nestjs-libraries/database/prisma/utm-presets/utm-preset.repository';
import { UtmPresetDto } from '@gitroom/nestjs-libraries/dtos/utm-preset/utm-preset.dto';

@Injectable()
export class UtmPresetService {
  constructor(private _utmPresetRepository: UtmPresetRepository) {}

  getPresetsByOrgId(orgId: string) {
    return this._utmPresetRepository.getPresetsByOrgId(orgId);
  }

  getPresetByChannel(orgId: string, channelId: string) {
    return this._utmPresetRepository.getPresetByChannel(orgId, channelId);
  }

  getDefaultPreset(orgId: string) {
    return this._utmPresetRepository.getDefaultPreset(orgId);
  }

  createOrUpdatePreset(orgId: string, preset: UtmPresetDto, id?: string) {
    return this._utmPresetRepository.createOrUpdatePreset(orgId, preset, id);
  }

  deletePreset(orgId: string, id: string) {
    return this._utmPresetRepository.deletePreset(orgId, id);
  }
}
