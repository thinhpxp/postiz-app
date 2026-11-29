import { BadRequestException, Injectable } from '@nestjs/common';
import { BrandMemoryRepository } from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.repository';
import { redactSecrets } from '@gitroom/nestjs-libraries/chat/redact.secrets';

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

@Injectable()
export class BrandMemoryService {
  constructor(private _brandMemoryRepository: BrandMemoryRepository) {}

  normalizeTopic(rawTopic?: string): string {
    const cleaned = (rawTopic || 'core')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50);

    return cleaned || 'core';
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

  async getAllByOrgId(organizationId: string) {
    const items = await this._brandMemoryRepository.getAllByOrgId(organizationId);
    // Keep "core" first, then remaining topics sorted alphabetically
    return items.sort((a, b) => {
      if (a.topic === 'core') return -1;
      if (b.topic === 'core') return 1;
      return a.topic.localeCompare(b.topic);
    });
  }

  getByTopic(organizationId: string, topic: string) {
    const normalized = this.normalizeTopic(topic);
    return this._brandMemoryRepository.getByTopic(organizationId, normalized);
  }

  async upsertTopic(
    organizationId: string,
    rawTopic: string,
    rawContent: string,
    mode: 'replace' | 'append' = 'replace'
  ) {
    const topic = this.normalizeTopic(rawTopic);
    let combinedContent = (rawContent ?? '').trimEnd();

    if (mode === 'append') {
      const existing = await this._brandMemoryRepository.getByTopic(
        organizationId,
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
        `Brand Memory topic "${topic}" vượt giới hạn cho phép (${lines}/${maxLines} dòng, ${bytes}/${maxBytes} bytes). Hãy rút gọn hoặc chia sang topic phụ như "products", "tone", "hashtags".`
      );
    }

    const saved = await this._brandMemoryRepository.upsertTopic(
      organizationId,
      topic,
      redactedText
    );

    return {
      ...saved,
      redacted: hadSecrets,
      stats: {
        lines,
        bytes,
        maxLines,
        maxBytes,
      },
    };
  }

  deleteTopic(organizationId: string, rawTopic: string) {
    const topic = this.normalizeTopic(rawTopic);
    return this._brandMemoryRepository.deleteTopic(organizationId, topic);
  }
}

