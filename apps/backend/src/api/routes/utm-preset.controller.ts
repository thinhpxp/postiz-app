import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { Organization } from '@prisma/client';
import { ApiTags } from '@nestjs/swagger';
import { UtmPresetService } from '@gitroom/nestjs-libraries/database/prisma/utm-presets/utm-preset.service';
import { UtmPresetDto } from '@gitroom/nestjs-libraries/dtos/utm-preset/utm-preset.dto';

@ApiTags('UTM Presets')
@Controller('/utm-presets')
export class UtmPresetController {
  constructor(private _utmPresetService: UtmPresetService) {}

  @Get('/')
  async getPresets(@GetOrgFromRequest() org: Organization) {
    return this._utmPresetService.getPresetsByOrgId(org.id);
  }

  @Get('/default')
  async getDefaultPreset(@GetOrgFromRequest() org: Organization) {
    return (await this._utmPresetService.getDefaultPreset(org.id)) || {};
  }

  @Get('/channel/:channelId')
  async getPresetByChannel(
    @GetOrgFromRequest() org: Organization,
    @Param('channelId') channelId: string
  ) {
    return (await this._utmPresetService.getPresetByChannel(org.id, channelId)) || {};
  }

  @Post('/')
  async createPreset(
    @GetOrgFromRequest() org: Organization,
    @Body() body: UtmPresetDto
  ) {
    return this._utmPresetService.createOrUpdatePreset(org.id, body);
  }

  @Delete('/:id')
  async deletePreset(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._utmPresetService.deletePreset(org.id, id);
  }

  @Put('/:id')
  async updatePreset(
    @Param('id') id: string,
    @GetOrgFromRequest() org: Organization,
    @Body() body: UtmPresetDto
  ) {
    return this._utmPresetService.createOrUpdatePreset(org.id, body, id);
  }
}
