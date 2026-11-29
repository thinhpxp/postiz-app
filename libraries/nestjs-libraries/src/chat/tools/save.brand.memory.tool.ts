import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import { BrandMemoryService } from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.service';

@Injectable()
export class SaveBrandMemoryTool implements AgentToolInterface {
  constructor(private _brandMemoryService: BrandMemoryService) {}
  name = 'saveBrandMemoryTool';
  optionalOnSelfHosted = true;

  run() {
    return createTool({
      id: 'saveBrandMemoryTool',
      description: `Save or update persistent Brand Memory for the current organization (brand identity, writing tone, products, hashtags, competitors, audience rules).
Use topic "core" for concise always-on brand context (max 200 lines / 16KB), or secondary topics like "products", "tone", "hashtags", "competitors" for detailed notes.
Set mode="append" when adding a new fact/rule so existing notes are preserved, or mode="replace" when organizing/rewriting the entire topic.
Secrets and API keys are automatically redacted before saving.`,
      mcp: {
        annotations: {
          title: 'Save Brand Memory',
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      inputSchema: z.object({
        topic: z
          .string()
          .describe(
            'Topic slug: "core" (always loaded), "products", "tone", "hashtags", "competitors", or a short custom slug'
          ),
        content: z
          .string()
          .describe('Markdown content to store in Brand Memory'),
        mode: z
          .enum(['replace', 'append'])
          .optional()
          .default('append')
          .describe(
            'Use "append" to add new notes onto existing content, or "replace" to overwrite the whole topic'
          ),
      }),
      outputSchema: z.object({
        saved: z.boolean().optional(),
        topic: z.string().optional(),
        redactedSecrets: z.boolean().optional(),
        lines: z.number().optional(),
        maxLines: z.number().optional(),
        bytes: z.number().optional(),
        maxBytes: z.number().optional(),
        error: z.string().optional(),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        try {
          const organizationId = JSON.parse(
            (context?.requestContext as any)?.get('organization') as string
          ).id;

          const result = await this._brandMemoryService.upsertTopic(
            organizationId,
            inputData.topic,
            inputData.content,
            inputData.mode || 'append'
          );

          return {
            saved: true,
            topic: result.topic,
            redactedSecrets: result.redacted,
            lines: result.stats.lines,
            maxLines: result.stats.maxLines,
            bytes: result.stats.bytes,
            maxBytes: result.stats.maxBytes,
          };
        } catch (err: any) {
          return {
            error: err?.message || 'Failed to save brand memory',
          };
        }
      },
    });
  }
}
