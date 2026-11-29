import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import { BrandMemoryService } from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.service';
import {
  buildApprovalRequiredResponse,
  checkRoutineOutputPolicy,
  requiresUserApproval,
} from '@gitroom/nestjs-libraries/chat/approval.helper';

@Injectable()
export class SaveBrandMemoryTool implements AgentToolInterface {
  constructor(private _brandMemoryService: BrandMemoryService) {}
  name = 'saveBrandMemoryTool';
  optionalOnSelfHosted = true;

  run() {
    return createTool({
      id: 'saveBrandMemoryTool',
      description: `Save or update persistent Brand Memory for a specific Brand Profile and topic inside the current organization.
Use "brand" to specify which Brand Profile (e.g. "sapnhap-org", "default") to save into (omit to target the currently active/default brand).
Use "topic" = "core" (concise always-on summary, max 200 lines / 16KB), "products", "tone", "hashtags", "competitors", or a custom sub-topic.
Set mode="append" when adding a new fact/rule to keep prior notes, or mode="replace" to rewrite the topic. Secrets/API keys are automatically redacted.`,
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
        brand: z
          .string()
          .optional()
          .describe(
            'Optional Brand Profile slug, name, or ID (e.g. "sapnhap-org"). Omit to use the active/default brand.'
          ),
        topic: z
          .string()
          .describe(
            'Topic inside the Brand Profile: "core", "products", "tone", "hashtags", "competitors", or a short custom topic'
          ),
        content: z
          .string()
          .describe('Markdown content to store in Brand Memory'),
        mode: z
          .enum(['replace', 'append'])
          .optional()
          .default('append')
          .describe(
            'Use "append" to add new notes onto existing content, or "replace" to overwrite the topic'
          ),
        approved: z
          .boolean()
          .optional()
          .describe(
            'Set true ONLY after the user approves saving Brand Memory via approveAction UI card'
          ),
      }),
      outputSchema: z.object({
        saved: z.boolean().optional(),
        brand: z
          .object({
            id: z.string(),
            slug: z.string(),
            name: z.string(),
          })
          .optional(),
        topic: z.string().optional(),
        redactedSecrets: z.boolean().optional(),
        lines: z.number().optional(),
        maxLines: z.number().optional(),
        bytes: z.number().optional(),
        maxBytes: z.number().optional(),
        requiresApproval: z.boolean().optional(),
        approvalMode: z.string().optional(),
        actionType: z.string().optional(),
        summary: z.string().optional(),
        details: z.any().optional(),
        instruction: z.string().optional(),
        error: z.string().optional(),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        const routineCheck = checkRoutineOutputPolicy(
          'save_brand_memory',
          context
        );
        if (!routineCheck.allowed) {
          return { saved: false, error: routineCheck.reason || 'Action blocked' };
        }
        try {
          const organizationId = JSON.parse(
            (context?.requestContext as any)?.get('organization') as string
          ).id;
          const activeBrandContextId = (context?.requestContext as any)?.get(
            'brandProfileId'
          ) as string | undefined;

          const targetBrand =
            inputData.brand ||
            (activeBrandContextId &&
            activeBrandContextId !== 'auto' &&
            activeBrandContextId !== 'none'
              ? activeBrandContextId
              : undefined);

          const approvalCheck = requiresUserApproval(
            'save_brand_memory',
            context,
            inputData.approved
          );
          if (approvalCheck.required) {
            return buildApprovalRequiredResponse({
              approvalMode: approvalCheck.approvalMode,
              actionType: 'save_brand_memory',
              summary: `Confirm saving Brand Memory (${targetBrand || 'active brand'} → ${inputData.topic})`,
              details: {
                brand: targetBrand || 'active/default',
                topic: inputData.topic,
                mode: inputData.mode || 'append',
                contentPreview: inputData.content.slice(0, 220),
              },
              retryToolName: 'saveBrandMemoryTool',
            });
          }

          const result = await this._brandMemoryService.upsertTopic(
            organizationId,
            targetBrand,
            inputData.topic,
            inputData.content,
            inputData.mode || 'append'
          );

          return {
            saved: true,
            brand: result.brand,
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
