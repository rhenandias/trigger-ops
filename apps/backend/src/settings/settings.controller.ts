import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Public } from '../auth/public.decorator';
import { Roles } from '../auth/roles.decorator';
import {
  RepositoryAccessMode,
  RepositoryPermission,
  UserRole,
} from '../database/entities';
import { SettingsService } from './settings.service';

class UpdateBrandingDto {
  @IsOptional()
  @IsBoolean()
  showLoginLogo?: boolean;

  @IsOptional()
  @IsString()
  colorTheme?: string | null;

  @IsOptional()
  @IsString()
  loginLogoDataUrl?: string | null;

  @IsOptional()
  @IsString()
  menuExpandedLogoDataUrl?: string | null;

  @IsOptional()
  @IsString()
  menuCollapsedLogoDataUrl?: string | null;
}

class PreviewRepoBindingDto {
  @IsUUID('4')
  repositoryId: string;

  @IsOptional()
  @IsEnum(RepositoryPermission)
  permission?: RepositoryPermission;
}

class UpdatePromptTemplateDto {
  @IsOptional()
  @IsString()
  template?: string | null;
}

class PreviewPromptDto {
  @IsOptional()
  @IsString()
  promptTemplate?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  credentialIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  channelIds?: string[];

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  attachmentIds?: string[];

  @IsOptional()
  @IsEnum(RepositoryAccessMode)
  repositoryAccessMode?: RepositoryAccessMode;

  @IsOptional()
  @IsEnum(RepositoryPermission)
  defaultRepositoryPermission?: RepositoryPermission;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PreviewRepoBindingDto)
  repositoryBindings?: PreviewRepoBindingDto[];

  @IsOptional()
  @IsString()
  automationName?: string;

  @IsOptional()
  @IsString()
  automationSlug?: string;

  @IsOptional()
  @IsString()
  envelopeOverride?: string;

  @IsOptional()
  @IsBoolean()
  artifactsEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  artifactsPublicByDefault?: boolean;
}

class ArtifactExtensionRuleDto {
  @IsString()
  ext: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @IsBoolean()
  isBinary?: boolean;

  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

class UpdateArtifactsSettingsDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(200)
  maxFileSizeMb?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ArtifactExtensionRuleDto)
  extensions?: ArtifactExtensionRuleDto[];

  @IsOptional()
  @IsBoolean()
  resetToDefault?: boolean;
}

class UpdateAttachmentsSettingsDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(200)
  maxFileSizeMb?: number;

  @IsOptional()
  @IsBoolean()
  persistExecutionAttachments?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ArtifactExtensionRuleDto)
  extensions?: ArtifactExtensionRuleDto[];

  @IsOptional()
  @IsBoolean()
  resetToDefault?: boolean;
}

class CreateWebhookFilterPresetDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  description?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  path: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  equals: string;
}

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('prompt-template')
  @ApiOperation({ summary: 'Retorna o modelo global de montagem de prompt de IA' })
  getPromptTemplate() {
    return this.settingsService.getPromptTemplateConfig();
  }

  @Put('prompt-template')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Atualiza (ou restaura o padrão) do modelo global de prompt de IA' })
  updatePromptTemplate(@Body() dto: UpdatePromptTemplateDto) {
    return this.settingsService.updatePromptTemplate(dto.template ?? null);
  }

  @Post('prompt-preview')
  @ApiOperation({ summary: 'Pré-visualiza o prompt final resultante com base no modelo global e credenciais' })
  previewPrompt(@Body() dto: PreviewPromptDto) {
    return this.settingsService.previewPrompt(dto);
  }

  @Public()
  @Get('branding')
  @ApiOperation({ summary: 'Retorna as configurações públicas de identidade visual (White Label)' })
  getBranding() {
    return this.settingsService.getBrandingConfig();
  }

  @Put('branding')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Atualiza as configurações de identidade visual (White Label)' })
  updateBranding(@Body() dto: UpdateBrandingDto) {
    return this.settingsService.updateBrandingConfig(dto);
  }

  @Get('artifacts')
  @ApiOperation({
    summary: 'Retorna as extensões permitidas e limite de tamanho para artefatos de execução',
  })
  getArtifactsConfig() {
    return this.settingsService.getArtifactsConfig();
  }

  @Put('artifacts')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Atualiza as extensões permitidas e limite de tamanho para artefatos de execução',
  })
  updateArtifactsConfig(@Body() dto: UpdateArtifactsSettingsDto) {
    return this.settingsService.updateArtifactsConfig(dto);
  }

  @Get('attachments')
  @ApiOperation({
    summary: 'Retorna as extensões permitidas, política de retenção e limite de tamanho para anexos de entrada',
  })
  getAttachmentsConfig() {
    return this.settingsService.getAttachmentsConfig();
  }

  @Put('attachments')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Atualiza as extensões permitidas, política de retenção e limite de tamanho para anexos de entrada',
  })
  updateAttachmentsConfig(@Body() dto: UpdateAttachmentsSettingsDto) {
    return this.settingsService.updateAttachmentsConfig(dto);
  }

  @Get('webhook-filter-presets')
  @ApiOperation({
    summary: 'Lista o catálogo de filtros determinísticos de webhook (padrão e personalizados)',
  })
  getWebhookFilterPresets() {
    return this.settingsService.getWebhookFilterPresets();
  }

  @Post('webhook-filter-presets')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({
    summary: 'Cria um novo filtro determinístico de webhook personalizado para uso recorrente',
  })
  createWebhookFilterPreset(@Body() dto: CreateWebhookFilterPresetDto) {
    return this.settingsService.createWebhookFilterPreset(dto);
  }

  @Delete('webhook-filter-presets/:id')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({
    summary: 'Remove um filtro determinístico de webhook personalizado',
  })
  deleteWebhookFilterPreset(@Param('id') id: string) {
    return this.settingsService.deleteWebhookFilterPreset(id);
  }
}
