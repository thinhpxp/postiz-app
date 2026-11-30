import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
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
import { AiProfilePortabilityService } from '@gitroom/nestjs-libraries/database/prisma/ai-routines/ai-profile-portability.service';
import {
  BrandMemoryDto,
  CreateBrandProfileDto,
  UpdateBrandProfileDto,
} from '@gitroom/nestjs-libraries/dtos/brand-memory/brand-memory.dto';

@ApiTags('Brand Memory')
@Controller('/brand-memory')
export class BrandMemoryController {
  constructor(
    private _brandMemoryService: BrandMemoryService,
    private _portabilityService: AiProfilePortabilityService
  ) {}

  @Get('/export-profile')
  async exportProfile(@GetOrgFromRequest() org: Organization) {
    return this._portabilityService.exportProfile(org.id);
  }

  @Post('/import-profile')
  async importProfile(
    @GetOrgFromRequest() org: Organization,
    @Body() body: { markdown: string }
  ) {
    return this._portabilityService.importProfile(
      org.id,
      body?.markdown || ''
    );
  }

  @Get('/')
  async list(@GetOrgFromRequest() org: Organization) {
    const brands = await this._brandMemoryService.listBrands(org.id);
    return {
      brands,
      limits: BRAND_MEMORY_LIMITS,
      defaultTopics: DEFAULT_BRAND_TOPICS,
    };
  }

  @Post('/brands')
  async createBrand(
    @GetOrgFromRequest() org: Organization,
    @Body() body: CreateBrandProfileDto
  ) {
    return this._brandMemoryService.createBrand(org.id, body);
  }

  @Put('/brands/:brandId')
  async updateBrand(
    @GetOrgFromRequest() org: Organization,
    @Param('brandId') brandId: string,
    @Body() body: UpdateBrandProfileDto
  ) {
    return this._brandMemoryService.updateBrand(org.id, brandId, body);
  }

  @Delete('/brands/:brandId')
  async deleteBrand(
    @GetOrgFromRequest() org: Organization,
    @Param('brandId') brandId: string
  ) {
    return this._brandMemoryService.deleteBrand(org.id, brandId);
  }

  @Put('/brands/:brandId/topics/:topic')
  async upsertTopic(
    @GetOrgFromRequest() org: Organization,
    @Param('brandId') brandId: string,
    @Param('topic') topic: string,
    @Body() body: BrandMemoryDto
  ) {
    return this._brandMemoryService.upsertTopic(
      org.id,
      brandId,
      topic,
      body.content,
      body.mode || 'replace',
      body.title
    );
  }

  @Delete('/brands/:brandId/topics/:topic')
  async deleteTopic(
    @GetOrgFromRequest() org: Organization,
    @Param('brandId') brandId: string,
    @Param('topic') topic: string
  ) {
    await this._brandMemoryService.deleteTopic(org.id, brandId, topic);
    return {
      success: true,
      brandId,
      topic: this._brandMemoryService.normalizeTopic(topic),
    };
  }
}
