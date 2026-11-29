import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BrandMemoryRepository } from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.repository';
import { redactSecrets } from '@gitroom/nestjs-libraries/chat/redact.secrets';
import {
  CreateBrandProfileDto,
  UpdateBrandProfileDto,
} from '@gitroom/nestjs-libraries/dtos/brand-memory/brand-memory.dto';

export const BRAND_MEMORY_LIMITS = {
  CORE_MAX_LINES: 200,
  CORE_MAX_BYTES: 16 * 1024,
  TOPIC_MAX_LINES: 500,
  TOPIC_MAX_BYTES: 32 * 1024,
} as const;

export const DEFAULT_BRAND_TOPICS = [
  'core',
  'products',
  'tone',
  'hashtags',
  'competitors',
] as const;

const TOPIC_ORDER = new Map<string, number>(
  DEFAULT_BRAND_TOPICS.map((t, idx) => [t, idx])
);

@Injectable()
export class BrandMemoryService {
  constructor(private _brandMemoryRepository: BrandMemoryRepository) {}

  normalizeSlug(raw?: string, fallback = 'default'): string {
    const cleaned = (raw || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50);

    return cleaned || fallback;
  }

  normalizeTopic(rawTopic?: string): string {
    return this.normalizeSlug(rawTopic, 'core');
  }

  private getLimitsForTopic(topic: string) {
    const isCore = topic === 'core';
    return {
      maxLines: isCore
        ? BRAND_MEMORY_LIMITS.CORE_MAX_LINES
        : BRAND_MEMORY_LIMITS.TOPIC_MAX_LINES,
      maxBytes: isCore
        ? BRAND_MEMORY_LIMITS.CORE_MAX_BYTES
        : BRAND_MEMORY_LIMITS.TOPIC_MAX_BYTES,
    };
  }

  private measureContent(content: string) {
    const lines = content ? content.split(/\r\n|\r|\n/).length : 0;
    const bytes = Buffer.byteLength(content || '', 'utf8');
    return { lines, bytes };
  }

  private sortMemories<T extends { topic: string }>(memories: T[]): T[] {
    return [...memories].sort((a, b) => {
      const oa = TOPIC_ORDER.has(a.topic) ? TOPIC_ORDER.get(a.topic)! : 99;
      const ob = TOPIC_ORDER.has(b.topic) ? TOPIC_ORDER.get(b.topic)! : 99;
      if (oa !== ob) return oa - ob;
      return a.topic.localeCompare(b.topic);
    });
  }

  private formatBrand<
    T extends {
      integrationIds: any;
      memories: Array<{ topic: string }>;
    },
  >(brand: T) {
    return {
      ...brand,
      integrationIds: Array.isArray(brand.integrationIds)
        ? (brand.integrationIds as string[])
        : [],
      memories: this.sortMemories(brand.memories || []),
    };
  }

  async listBrands(organizationId: string) {
    let brands = await this._brandMemoryRepository.getBrandsWithMemories(
      organizationId
    );

    if (brands.length === 0) {
      const created = await this._brandMemoryRepository.createBrand(
        organizationId,
        {
          slug: 'default',
          name: 'Thương hiệu mặc định',
          isDefault: true,
        }
      );
      brands = [created];
    }

    return brands.map((b) => this.formatBrand(b));
  }

  async createBrand(organizationId: string, dto: CreateBrandProfileDto) {
    const existingBrands = await this.listBrands(organizationId);
    const baseSlug = this.normalizeSlug(dto.slug || dto.name, 'brand');
    let slug = baseSlug;

    if (dto.slug) {
      const clash = existingBrands.find((b) => b.slug === slug);
      if (clash) {
        throw new BadRequestException(
          `Brand slug "${slug}" đã tồn tại trong Workspace.`
        );
      }
    } else {
      let suffix = 2;
      const used = new Set(existingBrands.map((b) => b.slug));
      while (used.has(slug)) {
        slug = `${baseSlug.slice(0, 45)}-${suffix++}`;
      }
    }

    const created = await this._brandMemoryRepository.createBrand(
      organizationId,
      {
        slug,
        name: dto.name.trim(),
        description: dto.description?.trim(),
        isDefault: dto.isDefault ?? false,
        integrationIds: dto.integrationIds || [],
      }
    );

    return this.formatBrand(created);
  }

  async updateBrand(
    organizationId: string,
    brandId: string,
    dto: UpdateBrandProfileDto
  ) {
    const existing = await this._brandMemoryRepository.getBrandById(
      organizationId,
      brandId
    );
    if (!existing) {
      throw new NotFoundException('Không tìm thấy Brand Profile.');
    }

    const updated = await this._brandMemoryRepository.updateBrand(
      organizationId,
      brandId,
      {
        name: dto.name?.trim(),
        description: dto.description?.trim(),
        isDefault: dto.isDefault,
        integrationIds: dto.integrationIds,
      }
    );

    return this.formatBrand(updated);
  }

  async deleteBrand(organizationId: string, brandId: string) {
    const existing = await this._brandMemoryRepository.getBrandById(
      organizationId,
      brandId
    );
    if (!existing) {
      throw new NotFoundException('Không tìm thấy Brand Profile.');
    }

    await this._brandMemoryRepository.deleteBrand(organizationId, brandId);

    const remaining = await this._brandMemoryRepository.getBrandsWithMemories(
      organizationId
    );
    if (remaining.length > 0 && !remaining.some((b) => b.isDefault)) {
      await this._brandMemoryRepository.updateBrand(
        organizationId,
        remaining[0].id,
        { isDefault: true }
      );
    }

    return { success: true };
  }

  async findBrandByQuery(organizationId: string, brandIdOrSlug?: string) {
    const allBrands = await this.listBrands(organizationId);
    if (!brandIdOrSlug || brandIdOrSlug === 'auto') {
      return allBrands.find((b) => b.isDefault) || allBrands[0] || null;
    }

    const needle = brandIdOrSlug.trim().toLowerCase();
    const slugged = this.normalizeSlug(brandIdOrSlug, '');
    return (
      allBrands.find(
        (b) =>
          b.id === brandIdOrSlug ||
          b.slug.toLowerCase() === needle ||
          (slugged && b.slug === slugged) ||
          b.name.toLowerCase() === needle
      ) || null
    );
  }

  async resolveBrandForContext(
    organizationId: string,
    options?: {
      brandIdOrSlug?: string | null;
      selectedIntegrationIds?: string[];
    }
  ) {
    const allBrands = await this.listBrands(organizationId);
    const requested = options?.brandIdOrSlug?.trim();

    if (requested === 'none') {
      return {
        activeBrand: null,
        allBrands,
        matchSource: 'none' as const,
      };
    }

    if (requested && requested !== 'auto') {
      const needle = requested.toLowerCase();
      const slugged = this.normalizeSlug(requested, '');
      const matched = allBrands.find(
        (b) =>
          b.id === requested ||
          b.slug.toLowerCase() === needle ||
          (slugged && b.slug === slugged) ||
          b.name.toLowerCase() === needle
      );
      if (matched) {
        return {
          activeBrand: matched,
          allBrands,
          matchSource: 'explicit' as const,
        };
      }
    }

    const selectedSet = new Set(
      (options?.selectedIntegrationIds || []).filter(Boolean)
    );
    if (selectedSet.size > 0) {
      let bestBrand: (typeof allBrands)[number] | null = null;
      let bestOverlap = 0;

      for (const b of allBrands) {
        const overlap = b.integrationIds.filter((id) =>
          selectedSet.has(id)
        ).length;
        if (
          overlap > bestOverlap ||
          (overlap > 0 && overlap === bestOverlap && b.isDefault)
        ) {
          bestOverlap = overlap;
          bestBrand = b;
        }
      }

      if (bestBrand) {
        return {
          activeBrand: bestBrand,
          allBrands,
          matchSource: 'channel_match' as const,
        };
      }
    }

    const defaultBrand = allBrands.find((b) => b.isDefault);
    if (defaultBrand) {
      return {
        activeBrand: defaultBrand,
        allBrands,
        matchSource: 'default' as const,
      };
    }

    if (allBrands.length === 1) {
      return {
        activeBrand: allBrands[0],
        allBrands,
        matchSource: 'single_brand' as const,
      };
    }

    return {
      activeBrand: null,
      allBrands,
      matchSource: 'ambiguous' as const,
    };
  }

  async upsertTopic(
    organizationId: string,
    brandIdOrSlug: string | undefined,
    rawTopic: string,
    rawContent: string,
    mode: 'replace' | 'append' = 'replace',
    rawTitle?: string
  ) {
    const brand = await this.findBrandByQuery(organizationId, brandIdOrSlug);
    if (!brand) {
      throw new NotFoundException(
        `Không tìm thấy Brand Profile "${brandIdOrSlug}".`
      );
    }

    const topic = this.normalizeTopic(rawTopic);
    const cleanTitle = rawTitle?.trim()?.slice(0, 80);
    let combinedContent = (rawContent ?? '').trimEnd();

    if (mode === 'append') {
      const existing = await this._brandMemoryRepository.getByBrandAndTopic(
        brand.id,
        topic
      );
      const prev = existing?.content?.trimEnd() || '';
      if (prev && combinedContent.trim()) {
        combinedContent = `${prev}\n\n${combinedContent.trim()}`;
      } else {
        combinedContent = prev || combinedContent;
      }
    }

    const { redactedText, hadSecrets } = redactSecrets(combinedContent);
    const { lines, bytes } = this.measureContent(redactedText);
    const { maxLines, maxBytes } = this.getLimitsForTopic(topic);

    if (lines > maxLines || bytes > maxBytes) {
      throw new BadRequestException(
        `Topic "${cleanTitle || topic}" trong Brand "${brand.name}" vượt giới hạn cho phép (${lines}/${maxLines} dòng, ${bytes}/${maxBytes} bytes). Hãy rút gọn hoặc chia sang topic phụ như "products", "tone", "hashtags".`
      );
    }

    const saved = await this._brandMemoryRepository.upsertTopic(
      organizationId,
      brand.id,
      topic,
      redactedText,
      cleanTitle
    );

    return {
      ...saved,
      brand: {
        id: brand.id,
        slug: brand.slug,
        name: brand.name,
      },
      redacted: hadSecrets,
      stats: {
        lines,
        bytes,
        maxLines,
        maxBytes,
      },
    };
  }

  async deleteTopic(
    organizationId: string,
    brandIdOrSlug: string,
    rawTopic: string
  ) {
    const brand = await this.findBrandByQuery(organizationId, brandIdOrSlug);
    if (!brand) {
      throw new NotFoundException(
        `Không tìm thấy Brand Profile "${brandIdOrSlug}".`
      );
    }

    const topic = this.normalizeTopic(rawTopic);
    return this._brandMemoryRepository.deleteTopic(
      organizationId,
      brand.id,
      topic
    );
  }
}
