import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { AiRoutineService } from '@gitroom/nestjs-libraries/database/prisma/ai-routines/ai-routine.service';
import {
  CreateAiRoutineDto,
  ToggleAiRoutineDto,
  UpdateAiRoutineDto,
} from '@gitroom/nestjs-libraries/dtos/ai-routines/ai-routine.dto';

@ApiTags('AI Routines')
@Controller('/ai-routines')
export class AiRoutinesController {
  constructor(private _aiRoutineService: AiRoutineService) {}

  @Get('/templates')
  getTemplates() {
    return {
      templates: this._aiRoutineService.getTemplates(),
    };
  }

  @Get('/')
  async listRoutines(@GetOrgFromRequest() org: Organization) {
    const routines = await this._aiRoutineService.listRoutines(org.id);
    return {
      routines,
      templates: this._aiRoutineService.getTemplates(),
    };
  }

  @Post('/')
  async createRoutine(
    @GetOrgFromRequest() org: Organization,
    @Body() body: CreateAiRoutineDto
  ) {
    return this._aiRoutineService.createRoutine(org.id, body);
  }

  @Put('/:id')
  async updateRoutine(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: UpdateAiRoutineDto
  ) {
    return this._aiRoutineService.updateRoutine(org.id, id, body);
  }

  @Delete('/:id')
  async deleteRoutine(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    await this._aiRoutineService.deleteRoutine(org.id, id);
    return { success: true, id };
  }

  @Post('/:id/toggle')
  async toggleRoutine(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: ToggleAiRoutineDto
  ) {
    return this._aiRoutineService.toggleRoutine(org.id, id, body.isActive);
  }

  @Post('/:id/run')
  async runRoutineNow(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._aiRoutineService.runNow(org.id, id);
  }

  @Get('/:id/runs')
  async listRoutineRuns(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    const runs = await this._aiRoutineService.listRuns(org.id, id);
    return { runs };
  }
}

