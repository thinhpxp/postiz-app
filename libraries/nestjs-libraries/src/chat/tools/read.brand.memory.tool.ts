import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import { BrandMemoryService } from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.service';

@Injectable()
export class ReadBrandMemoryTool implements AgentToolInterface {
  constructor(private _brandMemoryService: BrandMemoryService) {}
  name = 'readBrandMemoryTool';
  optionalOnSelfHosted = true;

  run() {
    return createTool({
      id: 'readBrandMemoryTool',
      description: `Read persistent Brand Memory stored for the current organization (brand voice, products, target audience, hashtags, competitors, or custom topics).
Call with a specific "topic" (e.g. "products", "tone", "hashtags", "competitors", "core") to read its Markdown content, or omit "topic" to list all saved memory topics alongside the "core" brand summary.`,
      mcp: {
        annotations: {
          title: 'Read Brand Memory',
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      inputSchema: z.object({
        topic: z
          .string()
          .optional()
          .describe(
            'Optional topic slug to read (e.g. "core", "products", "tone", "hashtags", "competitors"). Omit to list all saved topics.'
          ),
      }),
      outputSchema: z.object({
        topic: z.string().optional(),
        content: z.string().optional(),
        found: z.boolean().optional(),
        topics: z
          .array(
            z.object({
              topic: z.string(),
              lines: z.number(),
              updatedAt: z.string(),
            })
          )
          .optional(),
        coreContent: z.string().optional(),
        error: z.string().optional(),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        try {
          const organizationId = JSON.parse(
            (context?.requestContext as any)?.get('organization') as string
          ).id;

          if (!inputData.topic) {
            const all = await this._brandMemoryService.getAllByOrgId(organizationId);
            const core = all.find((m) => m.topic === 'core');
            return {
              topics: all.map((m) => ({
                topic: m.topic,
                lines: m.content ? m.content.split(/\r\n|\r|\n/).length : 0,
                updatedAt: m.updatedAt.toISOString(),
              })),
              coreContent: core?.content || '',
            };
          }

          const normalized = this._brandMemoryService.normalizeTopic(
            inputData.topic
          );
          const item = await this._brandMemoryService.getByTopic(
            organizationId,
            normalized
          );

          return {
            topic: normalized,
            content: item?.content || '',
            found: !!item,
          };
        } catch (err: any) {
          return {
            error: err?.message || 'Failed to read brand memory',
          };
        }
      },
    });
  }
}
