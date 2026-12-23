import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  ExecutionMode,
  RepositoryAccessMode,
  RepositoryPermission,
} from '../../database/entities';

export class AutomationRepositoryBindingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  repositoryId: string;

  @ApiPropertyOptional({ enum: RepositoryPermission, default: RepositoryPermission.READ_ONLY })
  @IsOptional()
  @IsEnum(RepositoryPermission)
  permission?: RepositoryPermission;
}

export class CreateAutomationDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'UUID v4 pré-gerado da automação (opcional; gerado automaticamente se omitido)',
  })
  @IsOptional()
  @IsUUID('4')
  id?: string;

  @ApiProperty({ example: 'ssh-health-scan' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'O slug deve conter apenas letras minúsculas, números e hífens.',
  })
  slug: string;

  @ApiProperty({ example: 'Varredura de Saúde SSH (RAM e Disco)' })
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name: string;

  @ApiPropertyOptional({ example: 'Infraestrutura', default: 'Geral' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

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

  @ApiPropertyOptional({ type: 'array', items: { type: 'object' } })
  @IsOptional()
  @IsArray()
  argsSchema?: Record<string, unknown>[];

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

  @ApiPropertyOptional({ example: 'gemini-4-neon-low' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  aiModel?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  aiOptions?: Record<string, unknown>;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowManual?: boolean;

  @ApiPropertyOptional({ type: [String], description: 'IDs de credenciais do Hub vinculadas' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  credentialIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Tags de credenciais injetadas automaticamente' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tagFilters?: string[];

  @ApiPropertyOptional({ type: [String], description: 'IDs de canais de notificação vinculados' })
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

  @ApiPropertyOptional({
    type: [AutomationRepositoryBindingDto],
    description: 'Repositórios vinculados com permissão individual (quando modo = SELECTED)',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AutomationRepositoryBindingDto)
  repositoryBindings?: AutomationRepositoryBindingDto[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  cronEnabled?: boolean;

  @ApiPropertyOptional({ example: '0 8,14 * * 1-5' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cronExpression?: string | null;

  @ApiPropertyOptional({ example: 'America/Sao_Paulo', default: 'America/Sao_Paulo' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  cronTimezone?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  webhookEnabled?: boolean;

  @ApiPropertyOptional({ example: 'uptime-kuma-api-down' })
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== '')
  @IsString()
  @MinLength(2, { message: 'O slug do webhook deve ter pelo menos 2 caracteres.' })
  @MaxLength(120)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'O slug do webhook deve conter apenas letras minúsculas, números e hífens.',
  })
  webhookSlug?: string | null;

  @ApiPropertyOptional({ description: 'Secret de autenticação do webhook (criptografado no banco)' })
  @IsOptional()
  @IsString()
  webhookSecret?: string | null;

  @ApiPropertyOptional({
    description: 'Filtro JSON determinístico (ex: { path: "heartbeat.status", equals: "0" })',
  })
  @IsOptional()
  @IsObject()
  webhookFilterExpr?: Record<string, unknown> | null;

  @ApiPropertyOptional({
    default: false,
    description: 'Marca automaticamente execuções ignoradas pelo filtro do webhook como resolvidas',
  })
  @IsOptional()
  @IsBoolean()
  webhookAutoResolveSkipped?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Habilita a geração de artefatos Markdown pelo agente' })
  @IsOptional()
  @IsBoolean()
  artifactsEnabled?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Disponibiliza artefatos gerados publicamente por padrão' })
  @IsOptional()
  @IsBoolean()
  artifactsPublicByDefault?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Marca automaticamente execuções concluídas com sucesso como resolvidas',
  })
  @IsOptional()
  @IsBoolean()
  autoResolveOnSuccess?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: 'IDs dos anexos persistentes vinculados à automação (disponíveis em Manual, Cron e Webhook)',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  attachmentIds?: string[];
}

export class UpdateAutomationDto {
  @ApiPropertyOptional({ example: 'ssh-health-scan' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'O slug deve conter apenas letras minúsculas, números e hífens.',
  })
  slug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @ApiPropertyOptional({ enum: ExecutionMode })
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

  @ApiPropertyOptional({ type: 'array', items: { type: 'object' } })
  @IsOptional()
  @IsArray()
  argsSchema?: Record<string, unknown>[];

  @ApiPropertyOptional()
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowManual?: boolean;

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

  @ApiPropertyOptional({ type: [String], description: 'IDs de canais de notificação vinculados' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  channelIds?: string[];

  @ApiPropertyOptional({ enum: RepositoryAccessMode })
  @IsOptional()
  @IsEnum(RepositoryAccessMode)
  repositoryAccessMode?: RepositoryAccessMode;

  @ApiPropertyOptional({ enum: RepositoryPermission })
  @IsOptional()
  @IsEnum(RepositoryPermission)
  defaultRepositoryPermission?: RepositoryPermission;

  @ApiPropertyOptional({ type: [AutomationRepositoryBindingDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AutomationRepositoryBindingDto)
  repositoryBindings?: AutomationRepositoryBindingDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  cronEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cronExpression?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  cronTimezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  webhookEnabled?: boolean;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== '')
  @IsString()
  @MinLength(2, { message: 'O slug do webhook deve ter pelo menos 2 caracteres.' })
  @MaxLength(120)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'O slug do webhook deve conter apenas letras minúsculas, números e hífens.',
  })
  webhookSlug?: string | null;

  @ApiPropertyOptional({ description: 'Preencha para definir ou rotacionar o secret do webhook' })
  @IsOptional()
  @IsString()
  webhookSecret?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  webhookFilterExpr?: Record<string, unknown> | null;

  @ApiPropertyOptional({
    description: 'Marca automaticamente execuções ignoradas pelo filtro do webhook como resolvidas',
  })
  @IsOptional()
  @IsBoolean()
  webhookAutoResolveSkipped?: boolean;

  @ApiPropertyOptional({ description: 'Habilita a geração de artefatos Markdown pelo agente' })
  @IsOptional()
  @IsBoolean()
  artifactsEnabled?: boolean;

  @ApiPropertyOptional({ description: 'Disponibiliza artefatos gerados publicamente por padrão' })
  @IsOptional()
  @IsBoolean()
  artifactsPublicByDefault?: boolean;

  @ApiPropertyOptional({
    description: 'Marca automaticamente execuções concluídas com sucesso como resolvidas',
  })
  @IsOptional()
  @IsBoolean()
  autoResolveOnSuccess?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: 'IDs dos anexos persistentes vinculados à automação',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  attachmentIds?: string[];
}

export class RunAutomationDto {
  @ApiPropertyOptional({ example: { disk_threshold: 80 } })
  @IsOptional()
  @IsObject()
  args?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [String],
    description: 'IDs de anexos avulsos enviados especificamente para esta execução manual/API',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  attachmentIds?: string[];
}
