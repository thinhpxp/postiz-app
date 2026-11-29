import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { AllProvidersSettings } from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/all.providers.settings';
import { Integration } from '@prisma/client';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import {
  approvalRequiredOutputSchema,
  ApprovalActionKind,
  buildApprovalRequiredResponse,
  checkRoutineOutputPolicy,
  requiresUserApproval,
} from '@gitroom/nestjs-libraries/chat/approval.helper';
import {
  ValidUrlExtension,
  ValidUrlPath,
} from '@gitroom/helpers/utils/valid.url.path';

const validUrlExtension = new ValidUrlExtension();
const validUrlPath = new ValidUrlPath();

// Same URL validation as MediaDto (valid.url.path) - each attachment must
// point to an allowed upload domain and a supported file extension.
const attachmentUrl = z
  .string()
  .refine((url) => validUrlPath.validate(url, {} as any), {
    message: validUrlPath.defaultMessage({} as any),
  })
  .refine((url) => validUrlExtension.validate(url, {} as any), {
    message: validUrlExtension.defaultMessage({} as any),
  });

// Attachments are either a plain URL string or { path, alt?, thumbnail?,
// thumbnailTimestamp? }, the same per-media fields as the public API.
const attachment = z.union([
  attachmentUrl,
  z.object({
    path: attachmentUrl,
    alt: z.string().optional(),
    thumbnail: attachmentUrl.optional(),
    thumbnailTimestamp: z.number().int().min(0).optional(),
  }),
]);

const toMedia = (
  a:
    | string
    | {
        path: string;
        alt?: string;
        thumbnail?: string;
        thumbnailTimestamp?: number;
      }
) =>
  typeof a === 'string'
    ? { path: a }
    : {
        path: a.path,
        alt: a.alt,
        thumbnail: a.thumbnail,
        thumbnailTimestamp: a.thumbnailTimestamp,
      };

@Injectable()
export class IntegrationSchedulePostTool implements AgentToolInterface {
  constructor(
    private _postsService: PostsService,
    private _integrationService: IntegrationService
  ) {}
  name = 'integrationSchedulePostTool';

  run() {
    return createTool({
      id: 'schedulePostTool',
      mcp: {
        annotations: {
          title: 'Schedule Social Media Post',
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
      description: `
Use this when the user wants to create a draft, scheduled, or immediate social media post on their connected channels, based on the integrationSchema tool.
Examples of the input shape:

A single LinkedIn post with one comment
- socialPost array length will be one
- postsAndComments array length will be two (one for the post, one for the comment)

20 Facebook posts each on individual days without comments
- socialPost array length will be 20
- postsAndComments array length will be one

Do not use this to update or delete existing posts.
On success, each item in output contains a previewUrl the user can open to see the post.
If validation fails, the result contains output.errors describing what to fix; the call can be retried with corrected parameters.
`,
      inputSchema: z.object({
        socialPost: z
          .array(
            z.object({
              integrationId: z
                .string()
                .describe('The id of the integration (not internal id)'),
              isPremium: z
                .boolean()
                .describe(
                  "If the integration is X, return if it's premium or not"
                ),
              date: z.string().describe('The date of the post in UTC time'),
              shortLink: z
                .boolean()
                .describe(
                  'If the post has a link inside, we can ask the user if they want to add a short link'
                ),
              type: z
                .enum(['draft', 'schedule', 'now'])
                .describe(
                  'The type of the post, if we pass now, we should pass the current date also'
                ),
              postsAndComments: z
                .array(
                  z.object({
                    content: z
                      .string()
                      .describe(
                        "The content of the post, HTML, Each line must be wrapped in <p> here is the possible tags: h1, h2, h3, u, strong, li, ul, p (you can't have u and strong together), img (<img src=\"...\">) only when the integration rules say pictures go inside the content, and span only for a mention in the exact format given by a mention tool from the integrationSchema tools"
                      ),
                    attachments: z
                      .array(attachment)
                      .describe(
                        'The media of the post: either an uploaded media URL string, or { path, alt?, thumbnail?, thumbnailTimestamp? } where path is the uploaded media URL, alt is its alt text, thumbnail is the path of an uploaded jpeg/png (returned by uploadFromUrlTool) used as the video thumbnail / cover, and thumbnailTimestamp is the video frame to use as the cover, in milliseconds'
                      ),
                  })
                )
                .describe(
                  'first item is the post, every other item is the comments'
                ),
              settings: z
                .array(
                  z.object({
                    key: z
                      .string()
                      .describe('Name of the settings key to pass'),
                    value: z
                      .any()
                      .describe(
                        'Value of the key, always prefer the id then label if possible. When the settings schema says a field is an id, pass the id returned by the channel tools, never the display label'
                      ),
                  })
                )
                .describe(
                  'This relies on the integrationSchema tool to get the settings [input:settings]'
                ),
            })
          )
          .describe('Individual post'),
        approved: z
          .boolean()
          .optional()
          .describe(
            'Set true ONLY after the user clicks Approve in the approveAction UI card'
          ),
      }),
      outputSchema: z.object({
        output: z
          .array(
            z.object({
              postId: z.string(),
              integration: z.string(),
              previewUrl: z
                .string()
                .describe(
                  'Public preview page of the created post, share it with the user'
                ),
            })
          )
          .or(z.object({ errors: z.string() }))
          .or(approvalRequiredOutputSchema),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        const organizationId = JSON.parse(
          (context?.requestContext as any)?.get('organization') as string
        ).id;
        const timezone =
          ((context?.requestContext as any)?.get('timezone') as string) ||
          'UTC';
        const approvedScheduleUtc = (context?.requestContext as any)?.get(
          'approvedScheduleUtc'
        ) as string | undefined;

        const effectivePosts = [];
        for (let idx = 0; idx < inputData.socialPost.length; idx++) {
          const next = { ...inputData.socialPost[idx] };
          const routineCheck = checkRoutineOutputPolicy(
            next.type === 'now'
              ? 'publish_now'
              : next.type === 'schedule'
              ? 'schedule_post'
              : 'draft_post',
            context
          );
          if (!routineCheck.allowed) {
            return {
              output: {
                errors: routineCheck.reason || 'Action blocked by routine policy',
              },
            };
          }
          if (routineCheck.coerceToDraft && next.type !== 'draft') {
            next.type = 'draft';
          }
          if (
            idx === 0 &&
            inputData.socialPost.length === 1 &&
            inputData.approved === true &&
            approvedScheduleUtc &&
            next.type === 'schedule'
          ) {
            next.date = approvedScheduleUtc;
          }
          effectivePosts.push(next);
        }

        const finalOutput = [];

        const integrations = {} as Record<string, Integration>;
        for (const platform of effectivePosts) {
          if (platform.type === 'schedule') {
            const rawDate = String(platform.date || '').trim();
            if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(rawDate)) {
              return {
                output: {
                  errors: `Schedule date "${rawDate}" must include explicit UTC "Z" or timezone offset (e.g. 2026-11-30T00:15:00Z for 07:15 in UTC+07:00).`,
                },
              };
            }
            const parsedMs = Date.parse(rawDate);
            if (Number.isNaN(parsedMs)) {
              return {
                output: {
                  errors: `Invalid schedule date "${rawDate}". Provide valid ISO-8601 UTC date.`,
                },
              };
            }
            if (parsedMs < Date.now() + 30_000) {
              return {
                output: {
                  errors: `Scheduled date (${new Date(
                    parsedMs
                  ).toISOString()}) is in the past relative to current UTC time (${new Date().toISOString()}). For immediate publish use type="now", or convert a future time in user timezone (${timezone}) and ask approval via approveAction.`,
                },
              };
            }
            platform.date = new Date(parsedMs).toISOString();
          }

          integrations[platform.integrationId] =
            await this._integrationService.getIntegrationById(
              organizationId,
              platform.integrationId
            );

          // Same server-side validation as the dashboard / public API
          // (settings DTO + media checkValidity + empty / too-long content).
          const settings = platform.settings.reduce(
            (acc: AllProvidersSettings, s: { key: string; value: any }) => ({
              ...acc,
              [s.key]: s.value,
            }),
            {} as AllProvidersSettings
          );

          const [validation] = await this._postsService.validatePosts(
            organizationId,
            [
              {
                integration: { id: platform.integrationId },
                settings,
                value: platform.postsAndComments.map((p: any) => ({
                  content: p.content,
                  image: (p.attachments || []).map(toMedia),
                })),
              },
            ]
          );

          if (validation.emptyContent) {
            return {
              output: {
                errors: `${validation.name}: Your post should have at least one character or one image.`,
              },
            };
          }

          if (platform.type !== 'draft') {
            if (!validation.valid) {
              return {
                output: {
                  errors: `${validation.name}: ${
                    validation.settingsError || 'Please fix your settings'
                  }, please fix it, and try integrationSchedulePostTool again.`,
                },
              };
            }

            if (validation.errors !== true) {
              return {
                output: {
                  errors: `${validation.name}: ${validation.errors}, please fix it, and try integrationSchedulePostTool again.`,
                },
              };
            }

            if (validation.tooLong) {
              return {
                output: {
                  errors: `${validation.name}: The maximum characters is ${validation.maximumCharacters}, please fix it, and try integrationSchedulePostTool again.`,
                },
              };
            }
          }
        }

        const hasNow = effectivePosts.some((p: any) => p.type === 'now');
        const hasSchedule = effectivePosts.some(
          (p: any) => p.type === 'schedule'
        );
        const actionKind: ApprovalActionKind = hasNow
          ? 'publish_now'
          : hasSchedule
          ? 'schedule_post'
          : 'draft_post';

        const approvalCheck = requiresUserApproval(
          actionKind,
          context,
          inputData.approved
        );
        if (approvalCheck.required) {
          return {
            output: buildApprovalRequiredResponse({
              approvalMode: approvalCheck.approvalMode,
              actionType: actionKind,
              summary: `Confirm ${actionKind} for ${effectivePosts.length} channel(s)`,
              details: effectivePosts.map((p: any) => ({
                integrationId: p.integrationId,
                channel:
                  integrations[p.integrationId]?.name ||
                  integrations[p.integrationId]?.providerIdentifier ||
                  p.integrationId,
                provider: integrations[p.integrationId]?.providerIdentifier,
                type: p.type,
                date: p.date,
                excerpt: (p.postsAndComments?.[0]?.content || '')
                  .replace(/<[^>]+>/g, ' ')
                  .trim()
                  .slice(0, 180),
                attachmentsCount: (p.postsAndComments || []).reduce(
                  (sum: number, item: any) =>
                    sum + (item.attachments?.length || 0),
                  0
                ),
              })),
              retryToolName: 'integrationSchedulePostTool',
            }),
          };
        }

        for (const post of effectivePosts) {
          const integration = integrations[post.integrationId];

          if (!integration) {
            throw new Error('Integration not found');
          }

          const output = await this._postsService.createPost(organizationId, {
            date: post.date,
            type: post.type as 'draft' | 'schedule' | 'now',
            shortLink: post.shortLink,
            tags: [],
            posts: [
              {
                integration,
                group: makeId(10),
                settings: post.settings.reduce(
                  (acc: AllProvidersSettings, s: { key: string; value: any }) => ({
                    ...acc,
                    [s.key]: s.value,
                  }),
                  {
                    __type: integration.providerIdentifier,
                  } as AllProvidersSettings
                ),
                value: post.postsAndComments.map((p: any) => ({
                  content: p.content,
                  id: makeId(10),
                  delay: 0,
                  image: p.attachments.map((a: any) => ({
                    id: makeId(10),
                    ...toMedia(a),
                  })),
                })),
              },
            ],
          }, 'MCP');
          // Same public preview page the calendar "Preview Post" button opens.
          finalOutput.push(
            ...output.map((p) => ({
              ...p,
              previewUrl: `${process.env.FRONTEND_URL}/p/${p.postId}?share=true`,
            }))
          );
        }

        return {
          output: finalOutput,
        };
      },
    });
  }
}
