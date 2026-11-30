import {
  Body,
  Controller,
  ForbiddenException,
  Headers,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { IntakeService } from '@gitroom/nestjs-libraries/chat/intake.service';

@ApiTags('Intake Webhooks')
@SkipThrottle()
@Controller('/')
export class IntakeWebhookController {
  constructor(private _intakeService: IntakeService) {}

  @Post('/telegram/webhook')
  async telegramWebhook(
    @Headers('x-telegram-bot-api-secret-token') secretHeader: string | undefined,
    @Body() body: any
  ) {
    if (!this._intakeService.verifyTelegramSecret(secretHeader)) {
      throw new ForbiddenException('Invalid Telegram webhook secret token');
    }

    const result = await this._intakeService.enqueueTelegramUpdate(body);
    if (!result.accepted && result.reason === 'unauthorized_chat') {
      throw new ForbiddenException('Unauthorized Telegram chat_id');
    }

    return {
      ok: true,
      ...result,
    };
  }
}
