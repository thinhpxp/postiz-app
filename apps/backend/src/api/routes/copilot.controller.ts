import {
  Logger,
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Req,
  Res,
  Query,
  Param,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import {
  CopilotRuntime,
  OpenAIAdapter,
  copilotRuntimeNodeHttpEndpoint,
} from '@copilotkit/runtime';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { Organization, User } from '@prisma/client';
import { SubscriptionService } from '@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { MastraAgent } from '@ag-ui/mastra';
import { MastraService } from '@gitroom/nestjs-libraries/chat/mastra.service';
import { PlatformConfigService } from '@gitroom/nestjs-libraries/database/prisma/platform-config/platform.config.service';
import { Request, Response } from 'express';
import { RequestContext } from '@mastra/core/di';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import { AuthorizationActions, Sections } from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { geminiCompatFetch } from '@gitroom/nestjs-libraries/chat/gemini.compat.fetch';
import {
  AiApprovalMode,
  normalizeApprovalMode,
} from '@gitroom/nestjs-libraries/chat/approval.helper';
import OpenAI from 'openai';

export type ChannelsContext = {
  integrations: string;
  organization: string;
  ui: string;
  brandProfileId?: string;
  approvalMode?: AiApprovalMode;
  timezone?: string;
  approvedScheduleUtc?: string;
};

const sanitizeTimezone = (raw?: string): string => {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (!candidate) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
};

const extractLatestApprovedScheduleUtc = (reqBody: any): string | undefined => {
  const messages = Array.isArray(reqBody?.body?.messages)
    ? reqBody.body.messages
    : Array.isArray(reqBody?.variables?.data?.messages)
    ? reqBody.variables.data.messages
    : [];
  if (messages.length === 0) return undefined;

  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  for (let i = messages.length - 1; i > lastUserIdx; i--) {
    const msg = messages[i];
    const candidates: string[] = [];
    if (typeof msg?.content === 'string') {
      candidates.push(msg.content);
    } else if (Array.isArray(msg?.content)) {
      for (const part of msg.content) {
        if (typeof part?.text === 'string') candidates.push(part.text);
        if (typeof part?.content === 'string') candidates.push(part.content);
      }
    }
    if (typeof msg?.result === 'string') {
      candidates.push(msg.result);
    }

    for (const raw of candidates) {
      if (
        !raw.includes('userSelectedScheduleUtc') ||
        !raw.includes('applyUserScheduleOverride')
      ) {
        continue;
      }
      try {
        const parsed = JSON.parse(raw);
        if (
          parsed?.approved === true &&
          parsed?.applyUserScheduleOverride === true &&
          typeof parsed?.userSelectedScheduleUtc === 'string'
        ) {
          const ts = Date.parse(parsed.userSelectedScheduleUtc);
          if (!Number.isNaN(ts) && ts > Date.now() + 30_000) {
            return new Date(ts).toISOString();
          }
        }
      } catch {
        // Ignore non-JSON payloads
      }
    }
  }

  return undefined;
};

// the copilot runtime writes its own CORS headers on the response, keep them aligned with main.ts
const copilotCors = () => ({
  origin: [
    process.env.FRONTEND_URL,
    'http://localhost:6274',
    ...(process.env.MAIN_URL ? [process.env.MAIN_URL] : []),
  ],
  credentials: !process.env.NOT_SECURED,
});

const getAiEnvConfig = () => {
  const apiKey = (process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '').trim();
  const model = (process.env.AI_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1').trim();
  const baseUrl = (process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || '').trim();
  const authStrategy = (
    process.env.AI_AUTH_STRATEGY ||
    process.env.OPENAI_AUTH_STRATEGY ||
    'bearer_token'
  ).trim();
  const approvalMode = normalizeApprovalMode(process.env.AI_APPROVAL_MODE);

  // If authStrategy is no_auth or baseUrl is local, it might not require apiKey
  const isLocalOrNoAuth =
    authStrategy === 'no_auth' ||
    (baseUrl &&
      (baseUrl.includes('localhost') ||
        baseUrl.includes('127.0.0.1') ||
        baseUrl.includes('11434') ||
        baseUrl.includes('1234') ||
        baseUrl.includes('8000') ||
        baseUrl.includes('8080')));

  const isConfigured = !!apiKey || isLocalOrNoAuth;

  return {
    apiKey,
    model,
    baseUrl,
    authStrategy,
    approvalMode,
    isLocalOrNoAuth,
    isConfigured,
  };
};

const getOpenAIClient = () => {
  const { apiKey, baseUrl, authStrategy } = getAiEnvConfig();
  const defaultHeaders: Record<string, string> = {};

  if (authStrategy === 'api_key_header' && apiKey) {
    defaultHeaders['api-key'] = apiKey;
  }

  return new OpenAI({
    apiKey: apiKey || (authStrategy === 'no_auth' ? 'none' : 'sk-placeholder'),
    ...(baseUrl ? { baseURL: baseUrl } : {}),
    ...(Object.keys(defaultHeaders).length > 0 ? { defaultHeaders } : {}),
    fetch: geminiCompatFetch as any,
  });
};

@Controller('/copilot')
export class CopilotController {
  constructor(
    private _subscriptionService: SubscriptionService,
    private _mastraService: MastraService,
    private _platformConfigService: PlatformConfigService,
    private _prisma: PrismaService
  ) {}

  @Get('/config')
  async getAiConfig(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() organization: Organization
  ) {
    const aiConfig = getAiEnvConfig();
    let maskedKey = '';
    if (aiConfig.apiKey) {
      if (aiConfig.apiKey.length > 8) {
        maskedKey = `${aiConfig.apiKey.slice(0, 4)}••••••••${aiConfig.apiKey.slice(-4)}`;
      } else {
        maskedKey = '••••••••';
      }
    }

    const isAdmin =
      !!user?.isSuperAdmin ||
      (organization as any)?.users?.[0]?.role === 'SUPERADMIN' ||
      (organization as any)?.users?.[0]?.role === 'ADMIN';

    return {
      isConfigured: aiConfig.isConfigured,
      maskedKey,
      model: aiConfig.model,
      baseUrl: aiConfig.baseUrl,
      authStrategy: aiConfig.authStrategy,
      approvalMode: aiConfig.approvalMode,
      isAdmin,
    };
  }

  @Post('/config')
  async saveAiConfig(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() organization: Organization,
    @Body()
    body: {
      apiKey?: string;
      model?: string;
      baseUrl?: string;
      authStrategy?: string;
      approvalMode?: AiApprovalMode;
    }
  ) {
    Logger.log(
      `Saving AI configuration: model=${body.model}, baseUrl=${body.baseUrl}, authStrategy=${body.authStrategy}, approvalMode=${body.approvalMode}, hasKey=${!!body.apiKey}`
    );

    const isAdmin =
      !!user?.isSuperAdmin ||
      (organization as any)?.users?.[0]?.role === 'SUPERADMIN' ||
      (organization as any)?.users?.[0]?.role === 'ADMIN' ||
      (organization as any)?.users?.some?.(
        (u: any) => u.role === 'SUPERADMIN' || u.role === 'ADMIN'
      );

    if (!isAdmin) {
      Logger.warn(
        `User ${user?.id} attempted to save AI config without admin permissions`
      );
      throw new HttpException(
        'Only administrators can configure AI settings',
        HttpStatus.FORBIDDEN
      );
    }

    const updatePayload: Record<string, string> = {};
    if (body.apiKey !== undefined && !body.apiKey.includes('••••')) {
      updatePayload.OPENAI_API_KEY = body.apiKey;
      process.env.OPENAI_API_KEY = body.apiKey;
      process.env.AI_API_KEY = body.apiKey;
    }
    if (body.model !== undefined) {
      updatePayload.OPENAI_MODEL = body.model;
      process.env.OPENAI_MODEL = body.model;
      process.env.AI_MODEL = body.model;
    }
    if (body.baseUrl !== undefined) {
      updatePayload.OPENAI_BASE_URL = body.baseUrl;
      process.env.OPENAI_BASE_URL = body.baseUrl;
      process.env.AI_BASE_URL = body.baseUrl;
    }
    if (body.authStrategy !== undefined) {
      updatePayload.OPENAI_AUTH_STRATEGY = body.authStrategy;
      process.env.OPENAI_AUTH_STRATEGY = body.authStrategy;
      process.env.AI_AUTH_STRATEGY = body.authStrategy;
    }
    if (body.approvalMode !== undefined) {
      const normalizedMode = normalizeApprovalMode(body.approvalMode);
      updatePayload.AI_APPROVAL_MODE = normalizedMode;
      process.env.AI_APPROVAL_MODE = normalizedMode;
    }

    await this._platformConfigService.savePlatformConfig('openai', updatePayload);
    MastraService.clearCache();

    const aiConfig = getAiEnvConfig();
    let maskedKey = '';
    if (aiConfig.apiKey) {
      maskedKey =
        aiConfig.apiKey.length > 8
          ? `${aiConfig.apiKey.slice(0, 4)}••••••••${aiConfig.apiKey.slice(-4)}`
          : '••••••••';
    }

    return {
      success: true,
      isConfigured: aiConfig.isConfigured,
      maskedKey,
      model: aiConfig.model,
      baseUrl: aiConfig.baseUrl,
      authStrategy: aiConfig.authStrategy,
      approvalMode: aiConfig.approvalMode,
      isAdmin: true,
    };
  }

  @Delete('/config')
  async deleteAiConfig(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() organization: Organization
  ) {
    const isAdmin =
      !!user?.isSuperAdmin ||
      (organization as any)?.users?.[0]?.role === 'SUPERADMIN' ||
      (organization as any)?.users?.[0]?.role === 'ADMIN';

    if (!isAdmin) {
      throw new HttpException(
        'Only administrators can configure AI settings',
        HttpStatus.FORBIDDEN
      );
    }

    await this._platformConfigService.deletePlatformConfig('openai');
    process.env.OPENAI_API_KEY = '';
    process.env.OPENAI_MODEL = '';
    process.env.OPENAI_BASE_URL = '';
    process.env.OPENAI_AUTH_STRATEGY = '';
    process.env.AI_API_KEY = '';
    process.env.AI_MODEL = '';
    process.env.AI_BASE_URL = '';
    process.env.AI_AUTH_STRATEGY = '';
    process.env.AI_APPROVAL_MODE = 'ask';
    MastraService.clearCache();

    return {
      success: true,
      isConfigured: false,
      maskedKey: '',
      model: 'gpt-4.1',
      baseUrl: '',
      authStrategy: 'bearer_token',
      approvalMode: 'ask',
      isAdmin: true,
    };
  }

  @Post('/chat')
  chatAgent(@Req() req: Request, @Res() res: Response) {
    const aiConfig = getAiEnvConfig();
    if (!aiConfig.isConfigured) {
      Logger.warn('AI provider not configured, chat functionality will not work');
      return res.status(400).json({
        error: 'AI_PROVIDER_NOT_CONFIGURED',
        message:
          'Trợ lý AI chưa được cấu hình. Vui lòng thiết lập API key hoặc URL máy chủ trong tab Cài đặt AI.',
      });
    }

    const copilotRuntimeHandler = copilotRuntimeNodeHttpEndpoint({
      endpoint: '/copilot/chat',
      cors: copilotCors(),
      runtime: new CopilotRuntime(),
      serviceAdapter: new OpenAIAdapter({
        model: aiConfig.model,
        openai: getOpenAIClient(),
      }),
    });

    return copilotRuntimeHandler(req, res);
  }

  @Post('/agent')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async agent(
    @Req() req: Request,
    @Res() res: Response,
    @GetOrgFromRequest() organization: Organization
  ) {
    const aiConfig = getAiEnvConfig();
    if (!aiConfig.isConfigured) {
      Logger.warn('AI provider not configured, agent functionality will not work');
      return res.status(400).json({
        error: 'AI_PROVIDER_NOT_CONFIGURED',
        message:
          'Trợ lý AI chưa được cấu hình. Vui lòng thiết lập API key hoặc URL máy chủ trong tab Cài đặt AI.',
      });
    }
    const mastra = await this._mastraService.mastra();
    const requestContext = new RequestContext<ChannelsContext>();
    requestContext.set(
      'integrations',
      req?.body?.body?.forwardedProps?.integrations || []
    );

    requestContext.set('organization', JSON.stringify(organization));
    requestContext.set('ui', 'true');
    requestContext.set(
      'brandProfileId',
      req?.body?.body?.forwardedProps?.brandProfileId || 'auto'
    );
    requestContext.set('approvalMode', aiConfig.approvalMode);
    requestContext.set(
      'timezone',
      sanitizeTimezone(req?.body?.body?.forwardedProps?.timezone)
    );
    const approvedScheduleUtc = extractLatestApprovedScheduleUtc(req?.body);
    if (approvedScheduleUtc) {
      requestContext.set('approvedScheduleUtc', approvedScheduleUtc);
    }

    const agents = MastraAgent.getLocalAgents({
      resourceId: organization.id,
      mastra,
      requestContext: requestContext as any,
    });

    const runtime = new CopilotRuntime({
      agents,
    });

    const copilotRuntimeHandler = copilotRuntimeNodeHttpEndpoint({
      endpoint: '/copilot/agent',
      cors: copilotCors(),
      runtime,
      serviceAdapter: new OpenAIAdapter({
        model: aiConfig.model,
        openai: getOpenAIClient(),
      }),
    });

    return copilotRuntimeHandler(req, res);
  }

  @Get('/credits')
  calculateCredits(
    @GetOrgFromRequest() organization: Organization,
    @Query('type')
    type: 'ai_images' | 'ai_videos' | 'clipping_minutes'
  ) {
    return this._subscriptionService.checkCredits(
      organization,
      type || 'ai_images'
    );
  }

  @Get('/:thread/list')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async getMessagesList(
    @GetOrgFromRequest() organization: Organization,
    @Param('thread') threadId: string
  ): Promise<any> {
    const aiConfig = getAiEnvConfig();
    if (!aiConfig.isConfigured) {
      return { messages: [] };
    }
    try {
      const mastra = await this._mastraService.mastra();
      const memory = await mastra.getAgent('postiz').getMemory();
      return await memory.recall({
        resourceId: organization.id,
        threadId,
      });
    } catch (err) {
      Logger.warn(`Could not recall messages for thread ${threadId}: ${err}`);
      return { messages: [] };
    }
  }

  @Put('/:thread')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async updateThreadTitle(
    @GetOrgFromRequest() organization: Organization,
    @Param('thread') threadId: string,
    @Body() body: { title: string }
  ) {
    const title = (body?.title || '').trim();
    if (!title) {
      throw new HttpException(
        'Tiêu đề không được để trống',
        HttpStatus.BAD_REQUEST
      );
    }

    const thread = await this._prisma.mastra_threads.findFirst({
      where: { id: threadId, resourceId: organization.id },
    });

    if (!thread) {
      throw new HttpException(
        'Không tìm thấy cuộc hội thoại',
        HttpStatus.NOT_FOUND
      );
    }

    await this._prisma.mastra_threads.update({
      where: { id: threadId },
      data: {
        title,
        updatedAt: new Date(),
      },
    });

    return {
      success: true,
      thread: {
        id: threadId,
        title,
      },
    };
  }

  @Delete('/:thread')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async deleteThread(
    @GetOrgFromRequest() organization: Organization,
    @Param('thread') threadId: string
  ) {
    const thread = await this._prisma.mastra_threads.findFirst({
      where: { id: threadId, resourceId: organization.id },
    });

    if (!thread) {
      throw new HttpException(
        'Không tìm thấy cuộc hội thoại',
        HttpStatus.NOT_FOUND
      );
    }

    await this._prisma.mastra_messages.deleteMany({
      where: { thread_id: threadId },
    });

    await this._prisma.mastra_threads.delete({
      where: { id: threadId },
    });

    return {
      success: true,
    };
  }

  @Get('/list')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async getList(@GetOrgFromRequest() organization: Organization) {
    const aiConfig = getAiEnvConfig();
    if (!aiConfig.isConfigured) {
      return { threads: [] };
    }
    try {
      const allThreads = await this._prisma.mastra_threads.findMany({
        where: { resourceId: organization.id },
        orderBy: { createdAt: 'desc' },
      });

      if (!allThreads.length) {
        return { threads: [] };
      }

      const allMessages = await this._prisma.mastra_messages.findMany({
        where: { thread_id: { in: allThreads.map((t) => t.id) } },
        orderBy: { createdAt: 'asc' },
      });

      const msgsByThread: Record<string, typeof allMessages> = {};
      for (const m of allMessages) {
        if (!msgsByThread[m.thread_id]) {
          msgsByThread[m.thread_id] = [];
        }
        msgsByThread[m.thread_id].push(m);
      }

      const now = Date.now();
      const validThreads: typeof allThreads = [];
      const invalidThreadIds: string[] = [];

      for (const t of allThreads) {
        const threadMsgs = msgsByThread[t.id] || [];
        const hasValidAssistant = threadMsgs.some((m) => {
          if (m.role !== 'assistant') return false;
          return (
            m.content.includes('"type":"text"') ||
            (!m.content.includes('"type":"error"') && m.content.length > 20)
          );
        });

        if (hasValidAssistant) {
          validThreads.push(t);
        } else {
          // If older than 30 seconds, mark for purging
          const age = now - new Date(t.createdAt).getTime();
          if (age > 30000) {
            invalidThreadIds.push(t.id);
          }
        }
      }

      // Purge invalid/failed/draft threads without assistant reply
      if (invalidThreadIds.length > 0) {
        try {
          await this._prisma.mastra_messages.deleteMany({
            where: { thread_id: { in: invalidThreadIds } },
          });
          await this._prisma.mastra_threads.deleteMany({
            where: { id: { in: invalidThreadIds } },
          });
          Logger.log(
            `Purged ${invalidThreadIds.length} unresponded threads for org ${organization.id}`
          );
        } catch (purgeErr) {
          Logger.warn(`Failed to purge unresponded threads: ${purgeErr}`);
        }
      }

      // Ensure each valid thread has a title
      const threadsWithTitles = await Promise.all(
        validThreads.map(async (t) => {
          let title = (t.title || '').trim();
          if (!title) {
            const threadMsgs = msgsByThread[t.id] || [];
            const firstUserMsg = threadMsgs.find((m) => m.role === 'user');
            if (firstUserMsg?.content) {
              try {
                const parsed = JSON.parse(firstUserMsg.content);
                if (parsed?.parts && Array.isArray(parsed.parts)) {
                  const textPart = parsed.parts.find(
                    (x: any) => x.type === 'text'
                  );
                  if (textPart?.text)
                    title = textPart.text.trim().slice(0, 50);
                } else if (parsed?.content) {
                  title = String(parsed.content).trim().slice(0, 50);
                }
              } catch {
                title = firstUserMsg.content.trim().slice(0, 50);
              }
            }
            if (!title) {
              title = 'Cuộc trò chuyện mới';
            }
            try {
              await this._prisma.mastra_threads.update({
                where: { id: t.id },
                data: { title },
              });
            } catch {
              // Ignore title update error
            }
          }
          return {
            id: t.id,
            title,
          };
        })
      );

      return {
        threads: threadsWithTitles,
      };
    } catch (err) {
      Logger.warn(`Could not list threads: ${err}`);
      return { threads: [] };
    }
  }
}

