import { IsIn, IsOptional, IsString } from 'class-validator';

export class BrandMemoryDto {
  @IsString()
  content: string;

  @IsOptional()
  @IsIn(['replace', 'append'])
  mode?: 'replace' | 'append';
}

