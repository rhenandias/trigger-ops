import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ExecutionMode,
  RepositoryAccessMode,
  RepositoryPermission,
} from '../../database/entities';

export class PlaygroundRepositoryBindingDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsUUID('4')
  repositoryId: string;

  @ApiPropertyOptional({ enum: RepositoryPermission, default: RepositoryPermission.READ_ONLY })
  @IsOptional()
  @IsEnum(RepositoryPermission)
  permission?: RepositoryPermission;
}

export class PlaygroundExecuteDto {
  @ApiPropertyOptional({ example: 'Teste de diagnóstico SSH' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  title?: string;

  @ApiPropertyOptional({ enum: ExecutionMode, default: ExecutionMode.AI_PROMPT })
  @IsOptional()
  @IsEnum(ExecutionMode)
  executionMode?: ExecutionMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scriptContent?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  promptTemplate?: string | null;

  @ApiPropertyOptional({ default: 300 })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(3600)
  timeoutSec?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  aiProviderId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  aiModel?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  aiOptions?: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  credentialIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tagFilters?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  channelIds?: string[];

  @ApiPropertyOptional({ enum: RepositoryAccessMode, default: RepositoryAccessMode.NONE })
  @IsOptional()
  @IsEnum(RepositoryAccessMode)
  repositoryAccessMode?: RepositoryAccessMode;

  @ApiPropertyOptional({ enum: RepositoryPermission, default: RepositoryPermission.READ_ONLY })
  @IsOptional()
  @IsEnum(RepositoryPermission)
  defaultRepositoryPermission?: RepositoryPermission;

  @ApiPropertyOptional({ type: [PlaygroundRepositoryBindingDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlaygroundRepositoryBindingDto)
  repositoryBindings?: PlaygroundRepositoryBindingDto[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  artifactsEnabled?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  artifactsPublicByDefault?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: 'IDs de arquivos de anexo enviados para esta execução do Playground',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  attachmentIds?: string[];

  @ApiPropertyOptional({ description: 'Argumentos de entrada ou payload simulado (ex.: { webhook: ... })' })
  @IsOptional()
  @IsObject()
  inputArgs?: Record<string, unknown>;
}
