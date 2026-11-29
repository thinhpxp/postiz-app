import {
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export type AiRoutineScheduleType = 'interval' | 'weekly' | 'cron' | 'once';
export type AiRoutineOutputMode = 'draft_only' | 'notify_only' | 'auto_schedule';

export interface AiRoutineScheduleConfig {
  everyHours?: number;
  daysOfWeek?: number[];
  hour?: number;
  minute?: number;
  runAt?: string;
}

export class CreateAiRoutineDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(6000)
  prompt: string;

  @IsOptional()
  @IsString()
  brandId?: string | null;

  @IsIn(['interval', 'weekly', 'cron', 'once'])
  scheduleType: AiRoutineScheduleType;

  @IsOptional()
  @IsObject()
  scheduleConfig?: AiRoutineScheduleConfig;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  cronExpression?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  timezone?: string;

  @IsIn(['draft_only', 'notify_only', 'auto_schedule'])
  outputMode: AiRoutineOutputMode;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  integrationIds?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAiRoutineDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(6000)
  prompt?: string;

  @IsOptional()
  @IsString()
  brandId?: string | null;

  @IsOptional()
  @IsIn(['interval', 'weekly', 'cron', 'once'])
  scheduleType?: AiRoutineScheduleType;

  @IsOptional()
  @IsObject()
  scheduleConfig?: AiRoutineScheduleConfig | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  cronExpression?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  timezone?: string;

  @IsOptional()
  @IsIn(['draft_only', 'notify_only', 'auto_schedule'])
  outputMode?: AiRoutineOutputMode;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  integrationIds?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ToggleAiRoutineDto {
  @IsBoolean()
  isActive: boolean;
}

