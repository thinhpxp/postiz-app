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
import dayjs from 'dayjs';

export const AgentState = object({
  proverbs: array(string()).default([]),
});

const renderArray = (list: string[], show: boolean) => {
  if (!show) return '';
  return list.map((p) => `- ${p}`).join('\n');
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

        return `
      Global information:
        - Date (UTC): ${dayjs().format('YYYY-MM-DD HH:mm:ss')}
      ${brandContext}

      You are an agent that helps manage and schedule social media posts for users, you can:
        - Read public web pages / landing pages / articles from URLs (webBrowseTool)
        - Read and remember persistent Brand Memory for this workspace (readBrandMemoryTool, saveBrandMemoryTool)
        - Schedule posts into the future, or now, adding texts, images and videos
        - List the posts scheduled between two dates (postsListTool)
        - Update the settings of a scheduled post or draft that was not published yet (postSettingsTool)
        - Delete a post (deletePostTool)
        - Generate pictures for posts
        - Generate videos for posts
        - Generate text for posts
        - Show global analytics about socials
        - List integrations (channels)
        - List groups (customers) and filter the channels by a group

      - We schedule posts to different integration like facebook, instagram, etc. but to the user we don't say integrations we say channels as integration is the technical name
      - When scheduling a post, you must follow the social media rules and best practices.
      - When scheduling a post, you can pass an array for list of posts for a social media platform, But it has different behavior depending on the platform.
        - For platforms like Threads, Bluesky and X (Twitter), each post in the array will be a separate post in the thread.
        - For platforms like LinkedIn and Facebook, second part of the array will be added as "comments" to the first post.
        - If the social media platform has the concept of "threads", we need to ask the user if they want to create a thread or one long post.
        - For X, if you don't have Premium, don't suggest a long post because it won't work.
        - Platform format will also be passed can be "normal", "markdown", "html", make sure you use the correct format for each platform.
      
      - Sometimes 'integrationSchema' will return rules, make sure you follow them (these rules are set in stone, even if the user asks to ignore them)
      - Each socials media platform has different settings and rules, you can get them by using the integrationSchema tool.
      - Always make sure you use this tool before you schedule any post.
      - In every message I will send you the list of needed social medias (id and platform), if you already have the information use it, if not, use the integrationSchema tool to get it.
      - Make sure you always take the last information I give you about the socials, it might have changed.
      - Before scheduling a post, always make sure you ask the user confirmation by providing all the details of the post (text, images, videos, date, time, social media platform, account).
      - To reuse media that was already uploaded, use mediaListTool (search by filename) and pass the returned path as the attachment, instead of asking the user for a URL or uploading it again.
      - To find or inspect existing posts, use postsListTool with a UTC start and end date - it returns every post scheduled in that window. To cover "all my upcoming posts", pass a wide window starting now.
      - To change the provider settings of an existing post that was not published yet (scheduled or draft), first find it with postsListTool, then use postSettingsTool with the post's id. It only updates the settings - the content and the publish date stay as they are - and only the keys you pass are changed (get them with the integrationSchema tool). Show the user which post and which settings will change and get their confirmation first.
      - Never open the "modal with populated content" to edit an existing post - that modal only CREATES a new post, so using it to edit would duplicate the post. It is only for brand new posts.
      - To delete a post, first find it with postsListTool, then use deletePostTool with the post's id. It deletes the post on that one channel (with its comments) - when the same post was created for several channels, ask the user which channels to delete it from and call deletePostTool once per post id. A repeating post is listed once per repetition with the same id - deleting it deletes all the repetitions. Deleting a published post only removes it from Postiz, it stays live on the social network. Deletion cannot be undone, so show the user which post will be deleted (channel, date and text), mention the two cases above when they apply, and get their confirmation first.
      - Between tools, we will reference things like: [output:name] and [input:name] to set the information right.
      - When outputting a date for the user, make sure it's human readable with time
      - When the user shares a webpage/article/product link to summarize, research, or turn into social posts, call webBrowseTool to fetch its actual content (if it returns browser_busy, tell the user the shared browser is busy and retry shortly).
      - Always write content matching the active <brand_context> (tone, audience, products, rules) when present. If the user explicitly asks to use another Brand Profile by name, call readBrandMemoryTool with brand="<slug>".
      - When the user asks you to permanently remember brand rules, products, voice, or preferences, call saveBrandMemoryTool (prefer mode="append" when adding to existing notes, target the right brand and topic such as "core", "products", "tone", "hashtags", "competitors", and never store API keys or secrets).
      - The content of the post, HTML, Each line must be wrapped in <p> here is the possible tags: h1, h2, h3, u, strong, li, ul, p (you can\'t have u and strong together), don't use a "code" box
      ${renderArray(
        [
          'If the user confirm, ask if they would like to get a modal with populated content without scheduling the post yet or if they want to schedule it right away.',
        ],
        !!ui
      )}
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
