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
      description: `Read Brand Memory for a specific Brand Profile and/or topic in the workspace.
Each Brand Profile (e.g. "sapnhap-org", "default") contains structured topics: "core", "products", "tone", "hashtags", "competitors", or custom topics.
Pass "brand" (brand slug, name, or ID) to switch/read a specific brand profile when the user explicitly requests one, or omit "brand" to read the active/default brand.
Omit "topic" to read all saved topics inside that brand profile.`,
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
        brand: z
          .string()
          .optional()
          .describe(
            'Optional Brand Profile slug, name, or ID (e.g. "sapnhap-org"). Omit to read the active/default brand or list all brands.'
          ),
        topic: z
          .string()
          .optional()
          .describe(
            'Optional topic slug inside the Brand Profile ("core", "products", "tone", "hashtags", "competitors"). Omit to return all topics inside the brand.'
          ),
      }),
      outputSchema: z.object({
        brand: z
          .object({
            id: z.string(),
            slug: z.string(),
            name: z.string(),
          })
          .optional(),
        topic: z.string().optional(),
        content: z.string().optional(),
        found: z.boolean().optional(),
        memories: z
          .array(
            z.object({
              topic: z.string(),
              content: z.string(),
              updatedAt: z.string(),
            })
          )
          .optional(),
        availableBrands: z
          .array(
            z.object({
              id: z.string(),
              slug: z.string(),
              name: z.string(),
              isDefault: z.boolean(),
            })
          )
          .optional(),
        error: z.string().optional(),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        try {
          const organizationId = JSON.parse(
            (context?.requestContext as any)?.get('organization') as string
          ).id;
          const activeBrandContextId = (context?.requestContext as any)?.get(
            'brandProfileId'
          ) as string | undefined;

          const allBrands = await this._brandMemoryService.listBrands(
            organizationId
          );
          const availableBrands = allBrands.map((b) => ({
            id: b.id,
            slug: b.slug,
            name: b.name,
            isDefault: b.isDefault,
          }));

          const requestedBrand =
            inputData.brand ||
            (activeBrandContextId &&
            activeBrandContextId !== 'auto' &&
            activeBrandContextId !== 'none'
              ? activeBrandContextId
              : undefined);

          const brand = await this._brandMemoryService.findBrandByQuery(
            organizationId,
            requestedBrand
          );

          if (!brand) {
            return {
              found: false,
              availableBrands,
              error: requestedBrand
                ? `Không tìm thấy Brand Profile "${requestedBrand}".`
                : 'Workspace chưa có Brand Profile nào.',
            };
          }

          if (inputData.topic) {
            const normalizedTopic = this._brandMemoryService.normalizeTopic(
              inputData.topic
            );
            const item = brand.memories.find((m) => m.topic === normalizedTopic);
            return {
              brand: { id: brand.id, slug: brand.slug, name: brand.name },
              topic: normalizedTopic,
              content: item?.content || '',
              found: !!item,
              availableBrands,
            };
          }

          return {
            brand: { id: brand.id, slug: brand.slug, name: brand.name },
            found: true,
            memories: brand.memories
              .filter((m) => m.content?.trim())
              .map((m) => ({
                topic: m.topic,
                content: m.content,
                updatedAt: m.updatedAt.toISOString(),
              })),
            availableBrands,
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
