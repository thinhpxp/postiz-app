import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import {
  BRAND_MEMORY_LIMITS,
  BrandMemoryService,
  DEFAULT_BRAND_TOPICS,
} from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.service';
import { BrandMemoryDto } from '@gitroom/nestjs-libraries/dtos/brand-memory/brand-memory.dto';

@ApiTags('Brand Memory')
@Controller('/brand-memory')
export class BrandMemoryController {
  constructor(private _brandMemoryService: BrandMemoryService) {}

  @Get('/')
  async list(@GetOrgFromRequest() org: Organization) {
    const topics = await this._brandMemoryService.getAllByOrgId(org.id);
    return {
      topics,
      limits: BRAND_MEMORY_LIMITS,
      defaultTopics: DEFAULT_BRAND_TOPICS,
    };
  }

  @Get('/:topic')
  async getTopic(
    @GetOrgFromRequest() org: Organization,
    @Param('topic') topic: string
  ) {
    const normalized = this._brandMemoryService.normalizeTopic(topic);
    const found = await this._brandMemoryService.getByTopic(org.id, normalized);
    return (
      found || {
        topic: normalized,
        content: '',
      }
    );
  }

  @Put('/:topic')
  async upsertTopic(
    @GetOrgFromRequest() org: Organization,
    @Param('topic') topic: string,
    @Body() body: BrandMemoryDto
  ) {
    return this._brandMemoryService.upsertTopic(
      org.id,
      topic,
      body.content,
      body.mode || 'replace'
    );
  }

  @Delete('/:topic')
  async deleteTopic(
    @GetOrgFromRequest() org: Organization,
    @Param('topic') topic: string
  ) {
    await this._brandMemoryService.deleteTopic(org.id, topic);
    return { success: true, topic: this._brandMemoryService.normalizeTopic(topic) };
  }
}

