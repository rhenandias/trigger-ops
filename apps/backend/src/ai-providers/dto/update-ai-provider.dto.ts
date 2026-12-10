import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateAiProviderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @ApiPropertyOptional({ example: 'gemini-4-neon-medium' })
  @IsOptional()
  @IsString()
  defaultModel?: string;

  @ApiPropertyOptional({ example: ['gemini-4-neon-medium', 'gemini-4-neon-high'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  availableModels?: string[];

  @ApiPropertyOptional({
    example: {
      defaultTimeoutSec: 300,
      sandbox: false,
      permissionsAllow: ['command(regex:^ssh )'],
      permissionsDeny: [],
    },
  })
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(3600)
  defaultTimeoutSec?: number;
}

export class TestAiProviderDto {
  @ApiPropertyOptional({
    example: 'Responda apenas com "OK" e confirme que você está operando.',
  })
  @IsOptional()
  @IsString()
  prompt?: string;

  @ApiPropertyOptional({ example: 'gemini-4-neon-medium' })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({ example: 'low' })
  @IsOptional()
  @IsString()
  effort?: string;
}

export class StartCliTerminalDto {
  @ApiProperty({ enum: ['install', 'update', 'login'], example: 'login' })
  @IsIn(['install', 'update', 'login'])
  action!: 'install' | 'update' | 'login';

  @ApiPropertyOptional({ example: 92 })
  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(240)
  cols?: number;

  @ApiPropertyOptional({ example: 24 })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(100)
  rows?: number;
}

export class CliTerminalInputDto {
  @ApiProperty({ description: 'Sequência de caracteres ou teclas enviada ao PTY' })
  @IsString()
  @MaxLength(16384)
  data!: string;
}

export class CliTerminalResizeDto {
  @ApiProperty({ example: 92 })
  @IsInt()
  @Min(40)
  @Max(240)
  cols!: number;

  @ApiProperty({ example: 24 })
  @IsInt()
  @Min(10)
  @Max(100)
  rows!: number;
}
