import {
  Logger,
  Controller,
  Get,
  Post,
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
import { MastraAgent } from '@ag-ui/mastra';
import { MastraService } from '@gitroom/nestjs-libraries/chat/mastra.service';
import { PlatformConfigService } from '@gitroom/nestjs-libraries/database/prisma/platform-config/platform.config.service';
import { Request, Response } from 'express';
import { RequestContext } from '@mastra/core/di';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import { AuthorizationActions, Sections } from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import OpenAI from 'openai';

export type ChannelsContext = {
  integrations: string;
  organization: string;
  ui: string;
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
  });
};

@Controller('/copilot')
export class CopilotController {
  constructor(
    private _subscriptionService: SubscriptionService,
    private _mastraService: MastraService,
    private _platformConfigService: PlatformConfigService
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
    }
  ) {
    Logger.log(
      `Saving AI configuration: model=${body.model}, baseUrl=${body.baseUrl}, authStrategy=${body.authStrategy}, hasKey=${!!body.apiKey}`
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
    MastraService.clearCache();

    return {
      success: true,
      isConfigured: false,
      maskedKey: '',
      model: 'gpt-4.1',
      baseUrl: '',
      authStrategy: 'bearer_token',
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
    if (!process.env.OPENAI_API_KEY) {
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

  @Get('/list')
  @CheckPolicies([AuthorizationActions.Create, Sections.AI])
  async getList(@GetOrgFromRequest() organization: Organization) {
    if (!process.env.OPENAI_API_KEY) {
      return { threads: [] };
    }
    try {
      const mastra = await this._mastraService.mastra();
      const memory = await mastra.getAgent('postiz').getMemory();
      const list = await memory.listThreads({
        filter: { resourceId: organization.id },
        perPage: 100000,
        page: 0,
        orderBy: { field: 'createdAt', direction: 'DESC' },
      });

      return {
        threads: list.threads.map((p) => ({
          id: p.id,
          title: p.title,
        })),
      };
    } catch (err) {
      Logger.warn(`Could not list threads: ${err}`);
      return { threads: [] };
    }
  }
}

