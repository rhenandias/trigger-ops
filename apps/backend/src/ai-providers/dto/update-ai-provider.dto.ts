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
  MinLength,
} from 'class-validator';
import { AiProviderDriver } from '../../database/entities';

export const API_DRIVER_VALUES = [
  AiProviderDriver.GEMINI_API,
  AiProviderDriver.CLAUDE_API,
  AiProviderDriver.OPENAI_API,
  AiProviderDriver.DEEPSEEK_API,
] as const;

export class CreateApiAiProviderDto {
  @ApiProperty({ example: 'OpenAI — Projeto Principal' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'openai-projeto-principal' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  slug?: string;

  @ApiProperty({ enum: API_DRIVER_VALUES, example: AiProviderDriver.OPENAI_API })
  @IsIn(API_DRIVER_VALUES)
  driver!: (typeof API_DRIVER_VALUES)[number];

  @ApiProperty({ description: 'Chave de API do provedor (armazenada criptografada)' })
  @IsString()
  @MinLength(4)
  @MaxLength(512)
  apiKey!: string;

  @ApiPropertyOptional({
    description: 'Endpoint customizado opcional (ex.: proxy ou gateway compatível)',
    example: 'https://api.openai.com/v1',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  baseUrl?: string;

  @ApiPropertyOptional({ example: 'gpt-6.2-sol' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  defaultModel?: string;

  @ApiPropertyOptional({
    example: {
      effort: 'medium',
      defaultTimeoutSec: 300,
      enableTools: true,
      maxTurns: 25,
    },
  })
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}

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
    description: 'Nova chave de API (apenas para provedores de API)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  apiKey?: string;

  @ApiPropertyOptional({
    description: 'Endpoint customizado opcional (apenas para provedores de API)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  baseUrl?: string;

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
