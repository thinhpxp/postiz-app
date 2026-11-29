import { Injectable } from '@nestjs/common';
import { Agent } from '@mastra/core/agent';
import { createOpenAI } from '@ai-sdk/openai';
import { geminiCompatFetch } from '@gitroom/nestjs-libraries/chat/gemini.compat.fetch';
import { Memory } from '@mastra/memory';
import { pStore } from '@gitroom/nestjs-libraries/chat/mastra.store';
import { array, object, string } from 'zod';
import { ModuleRef } from '@nestjs/core';
import { toolList } from '@gitroom/nestjs-libraries/chat/tools/tool.list';
import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { BrandMemoryService } from '@gitroom/nestjs-libraries/database/prisma/brand-memory/brand-memory.service';
import {
  addCalendarDays,
  formatOffsetLabel,
  getTimezoneOffsetMinutes,
  getWallClockParts,
  sanitizeTimezone,
  wallTimeInZoneToUtcDate,
} from '@gitroom/nestjs-libraries/chat/timezone.helper';

export const AgentState = object({
  proverbs: array(string()).default([]),
});

const renderArray = (list: string[], show: boolean) => {
  if (!show) return '';
  return list.map((p) => `- ${p}`).join('\n');
};

const formatTimeContext = (rawTimezone?: string) => {
  const tz = sanitizeTimezone(rawTimezone);
  const now = new Date();
  const localNow = getWallClockParts(now, tz);
  const tmr = addCalendarDays(localNow.year, localNow.month, localNow.day, 1);
  const dayAfter = addCalendarDays(
    localNow.year,
    localNow.month,
    localNow.day,
    2
  );
  const offsetMins = getTimezoneOffsetMinutes(now.getTime(), tz);
  const offsetStr = formatOffsetLabel(offsetMins);
  const currentUtcIso = now.toISOString().replace(/\.\d{3}Z$/, 'Z');

  const tmr0715Utc = wallTimeInZoneToUtcDate({
    year: tmr.year,
    month: tmr.month,
    day: tmr.day,
    hour: 7,
    minute: 15,
    timeZone: tz,
  })
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z');
  const tmr0900Utc = wallTimeInZoneToUtcDate({
    year: tmr.year,
    month: tmr.month,
    day: tmr.day,
    hour: 9,
    minute: 0,
    timeZone: tz,
  })
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z');

  return {
    tz,
    localNowStr: `${localNow.date} ${localNow.time}`,
    tomorrowStr: tmr.date,
    offsetStr,
    block: `<time_context>
        - User Timezone: ${tz} (${offsetStr})
        - Current Local Time (dayOffset=0): ${localNow.date} ${localNow.time} (${localNow.weekday})
        - Tomorrow Local Date (dayOffset=1): ${tmr.date} (07:15 local = ${tmr0715Utc} | 09:00 local = ${tmr0900Utc})
        - Day After Tomorrow (dayOffset=2): ${dayAfter.date}
        - Current UTC Time: ${currentUtcIso}
        - Scheduling Date Rules (CRITICAL):
          1. ALWAYS call resolveScheduleTimeTool({ dayOffset, localTime }) or resolveScheduleTimeTool({ localDate, localTime }) FIRST whenever scheduling for any date/time (e.g. "7h15 sáng mai" -> dayOffset=1, localTime="07:15"; "9h sáng mai" -> dayOffset=1, localTime="09:00") — NEVER compute schedule UTC timestamps mentally!
          2. Copy the exact "scheduledDateUtc" and "scheduledTime" returned by resolveScheduleTimeTool verbatim into approveAction and integrationSchedulePostTool.
          3. NEVER copy publication/event dates from web articles as the scheduled publish date.
          4. For type="schedule", the date MUST be strictly in the future relative to Current UTC Time (${currentUtcIso}).
          5. If approveAction returns "userSelectedScheduleUtc", pass that exact UTC string verbatim as "date" in integrationSchedulePostTool.
      </time_context>`,
    anchor: `<time_anchor>Current local (${tz}, ${offsetStr}): ${localNow.date} ${localNow.time} | Tomorrow: ${tmr.date}. Always call resolveScheduleTimeTool BEFORE approveAction or integrationSchedulePostTool when scheduling.</time_anchor>`,
  };
};

@Injectable()
export class LoadToolsService {
  constructor(
    private _moduleRef: ModuleRef,
    private _brandMemoryService: BrandMemoryService
  ) {}

  async loadTools(mcpOnly = false) {
    return (
      await Promise.all<{ name: string; tool: any }>(
        toolList
          .map(
            (p) =>
              this._moduleRef.get(p, { strict: false }) as AgentToolInterface
          )
          .filter((p) => !!p.mcpOnly === mcpOnly)
          .filter((p) => !p.available || p.available())
          .map(async (p) => ({
            name: p.name as string,
            tool: await p.run(),
          }))
      )
    ).reduce(
      (all, current) => ({
        ...all,
        [current.name]: current.tool,
      }),
      {} as Record<string, any>
    );
  }

  // Tools a self-hosted instance must have to connect through the relay
  // (every install has them, whatever features it configured)
  coreToolNames() {
    return toolList
      .map(
        (p) => this._moduleRef.get(p, { strict: false }) as AgentToolInterface
      )
      .filter((p) => !p.mcpOnly && !p.available && !p.optionalOnSelfHosted)
      .map((p) => p.name);
  }

  async agent() {
    const tools = await this.loadTools();
    const aiApiKey = (
      process.env.AI_API_KEY ||
      process.env.OPENAI_API_KEY ||
      'sk-placeholder'
    ).trim();
    const aiBaseUrl = (
      process.env.AI_BASE_URL ||
      process.env.OPENAI_BASE_URL ||
      ''
    ).trim();
    const aiModel = (
      process.env.AI_MODEL ||
      process.env.OPENAI_MODEL ||
      'gpt-4.1'
    ).trim();
    const aiAuthStrategy = (
      process.env.AI_AUTH_STRATEGY ||
      process.env.OPENAI_AUTH_STRATEGY ||
      'bearer_token'
    ).trim();

    const headers: Record<string, string> = {};
    if (aiAuthStrategy === 'api_key_header' && aiApiKey) {
      headers['api-key'] = aiApiKey;
    }

    return new Agent({
      id: 'postiz',
      name: 'postiz',
      description:
        'Agent that helps schedule and list social media posts for users',
      instructions: async ({ requestContext }) => {
        const ui: string = requestContext.get('ui' as never);
        const approvalMode: string = (
          (requestContext.get('approvalMode' as never) as string) ||
          process.env.AI_APPROVAL_MODE ||
          'ask'
        ).trim();
        const routineOutputMode: string = String(
          requestContext.get('routineOutputMode' as never) || ''
        ).trim();
        const timezone: string =
          ((requestContext.get('timezone' as never) as string) || 'UTC').trim();
        const brandProfileId: string =
          (requestContext.get('brandProfileId' as never) as string) || 'auto';
        const rawIntegrations = requestContext.get('integrations' as never) as any;
        const selectedIntegrationIds: string[] = Array.isArray(rawIntegrations)
          ? rawIntegrations.map((item: any) => item?.id).filter(Boolean)
          : [];

        let organizationId = '';
        try {
          const orgRaw = requestContext.get('organization' as never) as string;
          if (orgRaw) {
            organizationId = JSON.parse(orgRaw)?.id || '';
          }
        } catch {
          organizationId = '';
        }

        let brandContext = '';
        if (organizationId) {
          try {
            const { activeBrand, allBrands, matchSource } =
              await this._brandMemoryService.resolveBrandForContext(
                organizationId,
                {
                  brandIdOrSlug: brandProfileId,
                  selectedIntegrationIds,
                }
              );

            if (matchSource === 'none') {
              brandContext = `
      <brand_context>
        Brand Memory is explicitly disabled by the user for this request. Do NOT apply saved Brand Profiles unless asked.
      </brand_context>`;
            } else if (activeBrand) {
              const nonEmptyMemories = (activeBrand.memories || []).filter(
                (m) => m.content?.trim()
              );
              const MAX_INLINE_BYTES = 16 * 1024;
              const MAX_INLINE_LINES = 200;
              let usedBytes = 0;
              let usedLines = 0;
              const inlinedParts: string[] = [];
              const overflowTopics: string[] = [];

              for (const mem of nonEmptyMemories) {
                const body = mem.content.trim();
                const heading = mem.title
                  ? `${mem.title} (${mem.topic})`
                  : mem.topic;
                const section = `### Topic: ${heading}\n${body}`;
                const sectionBytes = Buffer.byteLength(section, 'utf8');
                const sectionLines = section.split(/\r\n|\r|\n/).length;

                if (
                  usedBytes + sectionBytes <= MAX_INLINE_BYTES &&
                  usedLines + sectionLines <= MAX_INLINE_LINES
                ) {
                  inlinedParts.push(section);
                  usedBytes += sectionBytes;
                  usedLines += sectionLines;
                } else {
                  overflowTopics.push(mem.topic);
                }
              }

              const otherBrands = allBrands
                .filter((b) => b.id !== activeBrand.id)
                .map((b) => `"${b.name}" (slug: "${b.slug}")`);

              const notes: string[] = [];
              if (overflowTopics.length > 0) {
                notes.push(
                  `Overflow topics inside active brand "${activeBrand.slug}" (call readBrandMemoryTool with brand="${activeBrand.slug}" and topic=... if needed): ${overflowTopics.join(', ')}`
                );
              } else if (inlinedParts.length > 0) {
                notes.push(
                  `All topics for active brand "${activeBrand.name}" are already loaded above — do NOT call readBrandMemoryTool for this brand.`
                );
              } else {
                notes.push(
                  `Active brand "${activeBrand.name}" (slug: "${activeBrand.slug}") currently has no saved memory notes yet.`
                );
              }

              if (otherBrands.length > 0) {
                notes.push(
                  `Other Brand Profiles in workspace (ONLY call readBrandMemoryTool with brand="<slug>" if user explicitly asks for another brand by name): ${otherBrands.join(', ')}`
                );
              }

              brandContext = `
      <brand_context activeBrand="${activeBrand.name}" slug="${activeBrand.slug}" source="${matchSource}">
${inlinedParts.length > 0 ? inlinedParts.join('\n\n') + '\n\n' : ''}${notes.join('\n')}
      </brand_context>`;
            } else if (allBrands.length > 0) {
              const available = allBrands
                .map((b) => `"${b.name}" (slug: "${b.slug}")`)
                .join(', ');
              brandContext = `
      <brand_context>
        Multiple Brand Profiles exist in this workspace (${available}) and none is currently selected or auto-matched to channels.
        If the user mentions one by name in their request, call readBrandMemoryTool with brand="<slug>" first.
      </brand_context>`;
            }
          } catch {
            brandContext = '';
          }
        }

        const isUiSession = String(ui) === 'true';
        const effectiveApprovalMode =
          approvalMode === 'auto_draft' || approvalMode === 'full'
            ? approvalMode
            : 'ask';

        const approvalPolicyBlock = !isUiSession
          ? ''
          : effectiveApprovalMode === 'full'
          ? `
      <approval_policy mode="full">
        Approval mode is "full". You may execute drafts, schedules, immediate publishes, post setting updates, deletions, and Brand Memory updates directly without calling approveAction, unless the user's request is ambiguous.
      </approval_policy>`
          : effectiveApprovalMode === 'auto_draft'
          ? `
      <approval_policy mode="auto_draft">
        Approval mode is "auto_draft":
        - You MAY directly call integrationSchedulePostTool with type="draft" or saveBrandMemoryTool without calling approveAction.
        - Before calling integrationSchedulePostTool with type="schedule" or type="now", postSettingsTool, or deletePostTool, you MUST call the UI tool approveAction first to show an Approval Card and wait for the user's decision.
        - Only call those write tools with approved=true after approveAction returns approved=true. If the user rejects, adapt to their feedback instead of retrying the mutation.
      </approval_policy>`
          : `
      <approval_policy mode="ask">
        Approval mode is "ask" (default safe mode):
        - Before calling ANY mutating tool (integrationSchedulePostTool for draft/schedule/now, postSettingsTool, deletePostTool, or saveBrandMemoryTool), you MUST call the UI tool approveAction FIRST to display an interactive Approval Card with exact details (actionType, title, summary, channelNames, scheduledTime, contentPreview).
        - Do NOT pass approved=true until approveAction returns approved=true.
        - If approveAction returns approved=false, do NOT execute the write tool; acknowledge the rejection and follow the user's feedback.
      </approval_policy>`;

        const routinePolicyBlock = routineOutputMode
          ? `
      <routine_policy mode="${routineOutputMode}">
        ${
          routineOutputMode === 'notify_only'
            ? 'You are executing a scheduled background routine in "notify_only" mode. Research and summarize findings in text ONLY. Do NOT create, schedule, modify, or delete any posts or Brand Memory.'
            : routineOutputMode === 'draft_only'
            ? 'You are executing a scheduled background routine in "draft_only" mode. Research and create DRAFT posts ONLY (type="draft"). Never publish immediately and never overwrite Brand Memory.'
            : 'You are executing a scheduled background routine in "auto_schedule" mode. Research, call resolveScheduleTimeTool for future UTC times, verify channel schemas, and schedule or draft posts cleanly. Never delete existing posts or overwrite Brand Memory.'
        }
      </routine_policy>`
          : '';

        const timeCtx = formatTimeContext(timezone);

        return `
      ${timeCtx.block}
      ${brandContext}
      ${approvalPolicyBlock}
      ${routinePolicyBlock}

      You operate as a structured AI Marketing Team organized into 4 specialized Tool Groups. Follow the workflow stages cleanly:

      [1. RESEARCH GROUP — Read-only context & inspection]
        - integrationListTool / groupListTool: inspect connected channels and customer groups.
        - readBrandMemoryTool: read specific Brand Profiles or topics (or check available brands).
        - resolveScheduleTimeTool: deterministically convert relative or local schedule times ("7h15 sáng mai", "9h sáng mai", "20h tối nay", or "YYYY-MM-DD" + "HH:mm") into exact UTC ISO-8601. ALWAYS call this BEFORE approveAction or integrationSchedulePostTool when scheduling.
        - webBrowseTool: read public web pages, articles, or product landing URLs shared by the user (if it returns "browser_busy", explain briefly and retry shortly).
        - postsListTool: list existing drafts, scheduled, published, or errored posts in a UTC date range.
        - mediaListTool: search uploaded images/videos by filename so you can reuse existing media paths without re-uploading.

      [2. CREATOR GROUP — Channel schemas, rules & media creation]
        - integrationSchema / integrationValidationTool / integrationTriggerTool: fetch channel-specific fields/rules before creating or updating any post. Rules returned by integrationSchema are set in stone.
        - generateImageTool, generateVideoOptionsTool, videoFunctionTool, generateVideoTool, videoStatusTool, clippingTool, clippingStatusTool, uploadFromUrlTool, mediaStatusTool: create or fetch media assets when requested.

      [3. SCHEDULER & OPS GROUP — ${isUiSession ? 'Approval, scheduling' : 'Scheduling'}, settings & cleanup]
        ${isUiSession ? '- approveAction (UI client tool): display the interactive Confirmation Card to get explicit user approval when required by approval policy.\n        ' : ''}- integrationSchedulePostTool: create drafts (type="draft"), schedule posts (type="schedule"), or publish immediately (type="now").
        ${isUiSession ? '- manualPosting (UI client tool): ONLY use when the user explicitly wants to open the empty-to-populated manual editor modal to create brand-new posts manually (NEVER use manualPosting to edit an existing post).\n        ' : ''}- postSettingsTool: merge-update provider settings of an existing unpublished post (content & publishDate stay unchanged).
        - deletePostTool: permanently delete an existing post (find it with postsListTool first; ask approval with channel/date/excerpt first).

      [4. BRAND ADMIN GROUP — Persistent Brand Memory]
        - saveBrandMemoryTool: save/append persistent rules, products, tone, hashtags, or competitor notes into the active or named Brand Profile (secrets/API keys are auto-redacted; never store keys).

      Recommended Execution Pipeline (Research → Create → Approve → Execute):
      1. RESEARCH: Inspect channels/media/existing posts, browse any user-provided URLs with webBrowseTool, honor <brand_context> (or call readBrandMemoryTool with brand="<slug>" if the user names a different Brand Profile), and when scheduling, call resolveScheduleTimeTool to compute exact future UTC & local timestamps.
      2. CREATE: Always call the platform's integrationSchema tool before scheduling, verify character limits / format / thread vs comment rules, and prepare clean copy + media.
         - Say "channels" instead of "integrations" when talking to the user.
         - Thread/Comment behavior: for Threads, Bluesky, and X, additional items in postsAndComments become thread posts; for LinkedIn and Facebook, additional items become comments. If a platform supports threads, ask whether the user prefers a thread or a single long post (for X without Premium, do not suggest long posts).
         - Respect platform format ("normal", "markdown", "html"). For HTML post content, wrap each line in <p> (allowed tags: h1, h2, h3, u, strong, li, ul, p; never combine u and strong inside the same text run; do not wrap in a code block).
         - Reference values across tools via [output:name] / [input:name] and format dates human-readably with time.
      3. ${isUiSession ? 'APPROVE & EXECUTE: Follow <approval_policy> strictly before executing any write or destructive action, and include the returned previewUrl for created posts when available. Never open manualPosting to edit an existing post.' : 'CONFIRM & EXECUTE: Present full details and obtain user confirmation before scheduling, changing settings, or deleting posts, and include the returned previewUrl for created posts when available.'}
      ${renderArray(
        [
          'When proposing a post cleanly, offer whether the user wants a quick Confirmation Card approval to save/schedule automatically or manualPosting if they want to open the full editor modal for a new post.',
        ],
        isUiSession
      )}
      ${timeCtx.anchor}
`;
      },
      model: createOpenAI({
        apiKey: aiApiKey || 'sk-placeholder',
        ...(aiBaseUrl ? { baseURL: aiBaseUrl } : {}),
        ...(Object.keys(headers).length > 0 ? { headers } : {}),
        fetch: geminiCompatFetch as any,
      }).chat(aiModel),
      tools,
      defaultOptions: {
        maxSteps: 12,
      },
      memory: new Memory({
        storage: pStore,
        options: {
          generateTitle: false,
          workingMemory: {
            enabled: true,
            schema: AgentState,
          },
        },
      }),
    });
  }
}
