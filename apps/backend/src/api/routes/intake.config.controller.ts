import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { PlatformConfigService } from '@gitroom/nestjs-libraries/database/prisma/platform-config/platform.config.service';
import { IntakeService } from '@gitroom/nestjs-libraries/chat/intake.service';

const maskToken = (raw?: string): string => {
  const v = (raw || '').trim();
  if (!v) return '';
  return v.length > 8 ? `${v.slice(0, 4)}••••••••${v.slice(-4)}` : '••••••••';
};

@ApiTags('Intake Config')
@Controller('/intake')
export class IntakeConfigController {
  constructor(
    private _platformConfigService: PlatformConfigService,
    private _intakeService: IntakeService
  ) {}

  private isAdmin(user: User, organization: Organization): boolean {
    return (
      !!user?.isSuperAdmin ||
      (organization as any)?.users?.[0]?.role === 'SUPERADMIN' ||
      (organization as any)?.users?.[0]?.role === 'ADMIN'
    );
  }

  @Get('/config')
  getConfig(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() organization: Organization
  ) {
    const publicBaseUrl = (
      process.env.FRONTEND_URL ||
      process.env.MAIN_URL ||
      'http://localhost:4007'
    ).replace(/\/+$/, '');

    return {
      isAdmin: this.isAdmin(user, organization),
      organizationId: organization.id,
      telegram: {
        isConfigured: Boolean(
          (process.env.TELEGRAM_BOT_TOKEN || '').trim() &&
            (process.env.TELEGRAM_ALLOWED_CHAT_IDS || '').trim()
        ),
        hasBotToken: Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()),
        maskedBotToken: maskToken(process.env.TELEGRAM_BOT_TOKEN),
        hasWebhookSecret: Boolean(
          (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim()
        ),
        maskedWebhookSecret: maskToken(process.env.TELEGRAM_WEBHOOK_SECRET),
        allowedChatIds: (process.env.TELEGRAM_ALLOWED_CHAT_IDS || '').trim(),
        defaultOrgId:
          (process.env.TELEGRAM_DEFAULT_ORG_ID || '').trim() || organization.id,
        debounceSeconds: this._intakeService.getDebounceSeconds(),
        webhookUrl: `${publicBaseUrl}/api/telegram/webhook`,
      },
    };
  }

  @Post('/config')
  async saveConfig(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() organization: Organization,
    @Body()
    body: {
      telegram?: {
        botToken?: string;
        webhookSecret?: string;
        allowedChatIds?: string;
        defaultOrgId?: string;
        debounceSeconds?: number | string;
      };
    }
  ) {
    if (!this.isAdmin(user, organization)) {
      throw new HttpException(
        'Chỉ quản trị viên mới có quyền cấu hình Telegram Intake.',
        HttpStatus.FORBIDDEN
      );
    }

    if (body?.telegram) {
      const tgPayload: Record<string, string> = {};
      if (
        body.telegram.botToken !== undefined &&
        !body.telegram.botToken.includes('••••')
      ) {
        tgPayload.TELEGRAM_BOT_TOKEN = body.telegram.botToken.trim();
      }
      if (
        body.telegram.webhookSecret !== undefined &&
        !body.telegram.webhookSecret.includes('••••')
      ) {
        tgPayload.TELEGRAM_WEBHOOK_SECRET = body.telegram.webhookSecret.trim();
      }
      if (body.telegram.allowedChatIds !== undefined) {
        tgPayload.TELEGRAM_ALLOWED_CHAT_IDS =
          body.telegram.allowedChatIds.trim();
      }
      tgPayload.TELEGRAM_DEFAULT_ORG_ID = (
        body.telegram.defaultOrgId || organization.id
      ).trim();
      if (body.telegram.debounceSeconds !== undefined) {
        const secs = Math.min(
          30,
          Math.max(1, Math.round(Number(body.telegram.debounceSeconds) || 6))
        );
        tgPayload.TELEGRAM_DEBOUNCE_SECONDS = String(secs);
      }

      await this._platformConfigService.savePlatformConfig(
        'telegram-intake',
        tgPayload
      );
    }

    return this.getConfig(user, organization);
  }

  @Post('/telegram/register-webhook')
  async registerTelegramWebhook(
    @GetUserFromRequest() user: User,
    @GetOrgFromRequest() organization: Organization
  ) {
    if (!this.isAdmin(user, organization)) {
      throw new HttpException(
        'Chỉ quản trị viên mới có quyền đăng ký Webhook Telegram.',
        HttpStatus.FORBIDDEN
      );
    }
    const publicBaseUrl = (
      process.env.FRONTEND_URL ||
      process.env.MAIN_URL ||
      ''
    ).trim();
    if (!publicBaseUrl) {
      throw new HttpException(
        'Chưa cấu hình FRONTEND_URL công khai để đăng ký webhook.',
        HttpStatus.BAD_REQUEST
      );
    }
    return this._intakeService.registerTelegramWebhook(publicBaseUrl);
  }
}
