import { IsBoolean, IsDefined, IsOptional, IsString } from 'class-validator';

export class UtmPresetDto {
  @IsString()
  @IsDefined()
  name: string;

  @IsString()
  @IsOptional()
  channelId?: string;

  @IsString()
  @IsDefined()
  utmSource: string;

  @IsString()
  @IsDefined()
  utmMedium: string;

  @IsString()
  @IsOptional()
  utmCampaignDefault?: string;

  @IsBoolean()
  @IsOptional()
  isDefault?: boolean;
}
