import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'crypto';
import { In, Repository } from 'typeorm';
import {
  ARTIFACTS_CONFIG_SETTING_KEY,
  ArtifactExtensionRule,
  ArtifactSettingsConfig,
  DEFAULT_ARTIFACT_EXTENSIONS,
  DEFAULT_MAX_ARTIFACT_SIZE_MB,
  inferExtensionDefaults,
  normalizeExtension,
} from '../artifacts/artifact-formats.util';
import {
  ATTACHMENTS_CONFIG_SETTING_KEY,
  AttachmentExtensionRule,
  AttachmentSettingsConfig,
  DEFAULT_ATTACHMENT_EXTENSIONS,
  DEFAULT_MAX_ATTACHMENT_SIZE_MB,
  DEFAULT_PERSIST_EXECUTION_ATTACHMENTS,
  inferAttachmentExtensionDefaults,
} from '../attachments/attachment-formats.util';
import { CryptoService } from '../crypto/crypto.service';
import {
  AppSetting,
  Attachment,
  AttachmentScope,
  CodeRepository,
  CodeRepositoryStatus,
  Credential,
  NotificationChannel,
  RepositoryAccessMode,
  RepositoryPermission,
} from '../database/entities';
import {
  composeFinalPrompt,
  DEFAULT_PROMPT_ENVELOPE,
  PROMPT_ENVELOPE_SETTING_KEY,
  PROMPT_TEMPLATE_VARIABLES,
  PromptAttachmentContext,
  PromptRepositoryContext,
} from './prompt-composer.util';
import {
  BUILTIN_WEBHOOK_FILTER_PRESETS,
  WEBHOOK_FILTER_PRESETS_SETTING_KEY,
  WebhookFilterPresetItem,
} from '../webhooks/webhook-filter-presets.util';

export const BRANDING_CONFIG_SETTING_KEY = 'branding.config';
const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB por imagem
const DATA_URL_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/i;

export const ALLOWED_COLOR_THEMES = new Set<string>([
  'neutral',
  'zinc',
  'slate',
  'stone',
  'gray',
  'mauve',
  'olive',
  'mist',
  'taupe',
  'red',
  'rose',
  'pink',
  'fuchsia',
  'purple',
  'violet',
  'indigo',
  'blue',
  'sky',
  'cyan',
  'teal',
  'emerald',
  'green',
  'lime',
  'yellow',
  'amber',
  'orange',
]);

export interface BrandingConfig {
  showLoginLogo: boolean;
  colorTheme: string;
  loginLogoDataUrl: string | null;
  menuExpandedLogoDataUrl: string | null;
  menuCollapsedLogoDataUrl: string | null;
  updatedAt: Date | null;
}

interface StoredBrandingPayload {
  showLoginLogo?: boolean;
  colorTheme?: string;
  loginLogoDataUrl?: string | null;
  menuExpandedLogoDataUrl?: string | null;
  menuCollapsedLogoDataUrl?: string | null;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(AppSetting)
    private readonly settingsRepo: Repository<AppSetting>,
    @InjectRepository(Credential)
    private readonly credsRepo: Repository<Credential>,
    @InjectRepository(NotificationChannel)
    private readonly channelsRepo: Repository<NotificationChannel>,
    @InjectRepository(CodeRepository)
    private readonly codeReposRepo: Repository<CodeRepository>,
    @InjectRepository(Attachment)
    private readonly attachmentsRepo: Repository<Attachment>,
    private readonly cryptoService: CryptoService,
  ) {}

  async getPromptTemplateConfig() {
    const record = await this.settingsRepo.findOne({
      where: { key: PROMPT_ENVELOPE_SETTING_KEY },
    });
    const isCustom = Boolean(record?.value?.trim());
    return {
      template: isCustom ? record!.value : DEFAULT_PROMPT_ENVELOPE,
      defaultTemplate: DEFAULT_PROMPT_ENVELOPE,
      isCustom,
      updatedAt: record?.updatedAt ?? null,
      availableVariables: PROMPT_TEMPLATE_VARIABLES,
    };
  }

  async getRawPromptEnvelope(): Promise<string> {
    const record = await this.settingsRepo.findOne({
      where: { key: PROMPT_ENVELOPE_SETTING_KEY },
    });
    return record?.value?.trim() || DEFAULT_PROMPT_ENVELOPE;
  }

  async updatePromptTemplate(template: string | null) {
    const cleaned = template?.trim() ?? '';
    if (!cleaned || cleaned === DEFAULT_PROMPT_ENVELOPE.trim()) {
      await this.settingsRepo.delete({ key: PROMPT_ENVELOPE_SETTING_KEY });
      return this.getPromptTemplateConfig();
    }

    const entity = this.settingsRepo.create({
      key: PROMPT_ENVELOPE_SETTING_KEY,
      value: cleaned,
    });
    await this.settingsRepo.save(entity);
    return this.getPromptTemplateConfig();
  }

  private validateLogoDataUrl(value: string | null | undefined, label: string): string | null {
    if (value === null || value === undefined) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;

    const match = trimmed.match(DATA_URL_IMAGE_RE);
    if (!match) {
      throw new BadRequestException(
        `${label}: formato de imagem inválido. Envie PNG, JPG, WEBP, GIF ou SVG.`,
      );
    }

    const base64Data = match[2].replace(/\s+/g, '');
    const approxBytes = Math.floor((base64Data.length * 3) / 4);
    if (approxBytes > MAX_LOGO_BYTES) {
      throw new BadRequestException(`${label}: a imagem excede o tamanho máximo de 2 MB.`);
    }

    return `data:image/${match[1].toLowerCase()};base64,${base64Data}`;
  }

  private validateColorTheme(value: string | null | undefined): string {
    if (value === null || value === undefined) return 'neutral';
    const cleaned = value.trim().toLowerCase();
    if (!cleaned) return 'neutral';
    if (!ALLOWED_COLOR_THEMES.has(cleaned)) {
      throw new BadRequestException(`Tema de cores inválido: "${value}".`);
    }
    return cleaned;
  }

  async getBrandingConfig(): Promise<BrandingConfig> {
    const record = await this.settingsRepo.findOne({
      where: { key: BRANDING_CONFIG_SETTING_KEY },
    });

    if (!record?.value) {
      return {
        showLoginLogo: true,
        colorTheme: 'neutral',
        loginLogoDataUrl: null,
        menuExpandedLogoDataUrl: null,
        menuCollapsedLogoDataUrl: null,
        updatedAt: null,
      };
    }

    try {
      const parsed = JSON.parse(record.value) as StoredBrandingPayload;
      const resolvedTheme =
        parsed.colorTheme && ALLOWED_COLOR_THEMES.has(parsed.colorTheme)
          ? parsed.colorTheme
          : 'neutral';
      return {
        showLoginLogo: parsed.showLoginLogo !== false,
        colorTheme: resolvedTheme,
        loginLogoDataUrl: parsed.loginLogoDataUrl ?? null,
        menuExpandedLogoDataUrl: parsed.menuExpandedLogoDataUrl ?? null,
        menuCollapsedLogoDataUrl: parsed.menuCollapsedLogoDataUrl ?? null,
        updatedAt: record.updatedAt ?? null,
      };
    } catch {
      return {
        showLoginLogo: true,
        colorTheme: 'neutral',
        loginLogoDataUrl: null,
        menuExpandedLogoDataUrl: null,
        menuCollapsedLogoDataUrl: null,
        updatedAt: null,
      };
    }
  }

  async updateBrandingConfig(input: {
    showLoginLogo?: boolean;
    colorTheme?: string | null;
    loginLogoDataUrl?: string | null;
    menuExpandedLogoDataUrl?: string | null;
    menuCollapsedLogoDataUrl?: string | null;
  }): Promise<BrandingConfig> {
    const current = await this.getBrandingConfig();

    const nextShowLoginLogo =
      input.showLoginLogo !== undefined ? Boolean(input.showLoginLogo) : current.showLoginLogo;
    const nextColorTheme =
      input.colorTheme !== undefined
        ? this.validateColorTheme(input.colorTheme)
        : current.colorTheme;
    const nextLoginLogo =
      input.loginLogoDataUrl !== undefined
        ? this.validateLogoDataUrl(input.loginLogoDataUrl, 'Logo da tela de login')
        : current.loginLogoDataUrl;
    const nextMenuExpandedLogo =
      input.menuExpandedLogoDataUrl !== undefined
        ? this.validateLogoDataUrl(input.menuExpandedLogoDataUrl, 'Logo do menu (expandido)')
        : current.menuExpandedLogoDataUrl;
    const nextMenuCollapsedLogo =
      input.menuCollapsedLogoDataUrl !== undefined
        ? this.validateLogoDataUrl(input.menuCollapsedLogoDataUrl, 'Logo do menu (comprimido)')
        : current.menuCollapsedLogoDataUrl;

    const isDefault =
      nextShowLoginLogo === true &&
      nextColorTheme === 'neutral' &&
      !nextLoginLogo &&
      !nextMenuExpandedLogo &&
      !nextMenuCollapsedLogo;

    if (isDefault) {
      await this.settingsRepo.delete({ key: BRANDING_CONFIG_SETTING_KEY });
      return this.getBrandingConfig();
    }

    const payload: StoredBrandingPayload = {
      showLoginLogo: nextShowLoginLogo,
      colorTheme: nextColorTheme,
      loginLogoDataUrl: nextLoginLogo,
      menuExpandedLogoDataUrl: nextMenuExpandedLogo,
      menuCollapsedLogoDataUrl: nextMenuCollapsedLogo,
    };

    const entity = this.settingsRepo.create({
      key: BRANDING_CONFIG_SETTING_KEY,
      value: JSON.stringify(payload),
    });
    await this.settingsRepo.save(entity);
    return this.getBrandingConfig();
  }

  async getArtifactsConfig(): Promise<ArtifactSettingsConfig> {
    const record = await this.settingsRepo.findOne({
      where: { key: ARTIFACTS_CONFIG_SETTING_KEY },
    });

    if (!record?.value) {
      return {
        maxFileSizeMb: DEFAULT_MAX_ARTIFACT_SIZE_MB,
        extensions: DEFAULT_ARTIFACT_EXTENSIONS.map((item) => ({ ...item })),
        isCustom: false,
        updatedAt: null,
      };
    }

    try {
      const parsed = JSON.parse(record.value) as {
        maxFileSizeMb?: number;
        extensions?: ArtifactExtensionRule[];
      };
      const maxFileSizeMb =
        typeof parsed.maxFileSizeMb === 'number' &&
        Number.isFinite(parsed.maxFileSizeMb) &&
        parsed.maxFileSizeMb >= 1 &&
        parsed.maxFileSizeMb <= 200
          ? Math.round(parsed.maxFileSizeMb)
          : DEFAULT_MAX_ARTIFACT_SIZE_MB;

      const extensions = Array.isArray(parsed.extensions)
        ? parsed.extensions
            .map((item) => {
              const ext = normalizeExtension(String(item.ext || ''));
              if (!/^\.[a-z0-9][a-z0-9._-]{0,19}$/.test(ext)) return null;
              const inferred = inferExtensionDefaults(ext);
              const isDefault = DEFAULT_ARTIFACT_EXTENSIONS.some((d) => d.ext === ext);
              return {
                ext,
                label: String(item.label || inferred.label).trim().slice(0, 80) || inferred.label,
                mimeType:
                  String(item.mimeType || inferred.mimeType).trim().slice(0, 80) ||
                  inferred.mimeType,
                isBinary:
                  typeof item.isBinary === 'boolean' ? item.isBinary : inferred.isBinary,
                enabled: Boolean(item.enabled),
                isDefault,
              } as ArtifactExtensionRule;
            })
            .filter((x): x is ArtifactExtensionRule => Boolean(x))
        : DEFAULT_ARTIFACT_EXTENSIONS.map((item) => ({ ...item }));

      return {
        maxFileSizeMb,
        extensions,
        isCustom: true,
        updatedAt: record.updatedAt ?? null,
      };
    } catch {
      return {
        maxFileSizeMb: DEFAULT_MAX_ARTIFACT_SIZE_MB,
        extensions: DEFAULT_ARTIFACT_EXTENSIONS.map((item) => ({ ...item })),
        isCustom: false,
        updatedAt: null,
      };
    }
  }

  async updateArtifactsConfig(input: {
    maxFileSizeMb?: number;
    extensions?: Array<{
      ext: string;
      label?: string;
      mimeType?: string;
      isBinary?: boolean;
      enabled: boolean;
    }>;
    resetToDefault?: boolean;
  }): Promise<ArtifactSettingsConfig> {
    if (input.resetToDefault) {
      await this.settingsRepo.delete({ key: ARTIFACTS_CONFIG_SETTING_KEY });
      return this.getArtifactsConfig();
    }

    const current = await this.getArtifactsConfig();
    let nextMaxSize = current.maxFileSizeMb;
    if (input.maxFileSizeMb !== undefined) {
      if (
        !Number.isFinite(input.maxFileSizeMb) ||
        input.maxFileSizeMb < 1 ||
        input.maxFileSizeMb > 200
      ) {
        throw new BadRequestException(
          'O tamanho máximo por arquivo deve estar entre 1 MB e 200 MB.',
        );
      }
      nextMaxSize = Math.round(input.maxFileSizeMb);
    }

    let nextExtensions = current.extensions;
    if (input.extensions !== undefined) {
      const seen = new Set<string>();
      const validated: ArtifactExtensionRule[] = [];

      for (const raw of input.extensions) {
        const ext = normalizeExtension(String(raw.ext || ''));
        if (!/^\.[a-z0-9][a-z0-9._-]{0,19}$/.test(ext)) {
          throw new BadRequestException(
            `Extensão inválida: "${raw.ext}". Use letras/números iniciando com ponto (ex.: .csv, .xlsx).`,
          );
        }
        if (seen.has(ext)) {
          throw new BadRequestException(`A extensão "${ext}" foi informada em duplicidade.`);
        }
        seen.add(ext);

        const inferred = inferExtensionDefaults(ext);
        const isDefault = DEFAULT_ARTIFACT_EXTENSIONS.some((d) => d.ext === ext);
        validated.push({
          ext,
          label: String(raw.label || inferred.label).trim().slice(0, 80) || inferred.label,
          mimeType:
            String(raw.mimeType || inferred.mimeType).trim().slice(0, 80) || inferred.mimeType,
          isBinary: typeof raw.isBinary === 'boolean' ? raw.isBinary : inferred.isBinary,
          enabled: Boolean(raw.enabled),
          isDefault,
        });
      }

      nextExtensions = validated;
    }

    const entity = this.settingsRepo.create({
      key: ARTIFACTS_CONFIG_SETTING_KEY,
      value: JSON.stringify({
        maxFileSizeMb: nextMaxSize,
        extensions: nextExtensions,
      }),
    });
    await this.settingsRepo.save(entity);
    return this.getArtifactsConfig();
  }

  async getAttachmentsConfig(): Promise<AttachmentSettingsConfig> {
    const record = await this.settingsRepo.findOne({
      where: { key: ATTACHMENTS_CONFIG_SETTING_KEY },
    });

    if (!record?.value) {
      return {
        maxFileSizeMb: DEFAULT_MAX_ATTACHMENT_SIZE_MB,
        persistExecutionAttachments: DEFAULT_PERSIST_EXECUTION_ATTACHMENTS,
        extensions: DEFAULT_ATTACHMENT_EXTENSIONS.map((item) => ({ ...item })),
        isCustom: false,
        updatedAt: null,
      };
    }

    try {
      const parsed = JSON.parse(record.value) as {
        maxFileSizeMb?: number;
        persistExecutionAttachments?: boolean;
        extensions?: AttachmentExtensionRule[];
      };
      const maxFileSizeMb =
        typeof parsed.maxFileSizeMb === 'number' &&
        Number.isFinite(parsed.maxFileSizeMb) &&
        parsed.maxFileSizeMb >= 1 &&
        parsed.maxFileSizeMb <= 200
          ? Math.round(parsed.maxFileSizeMb)
          : DEFAULT_MAX_ATTACHMENT_SIZE_MB;

      const persistExecutionAttachments =
        typeof parsed.persistExecutionAttachments === 'boolean'
          ? parsed.persistExecutionAttachments
          : DEFAULT_PERSIST_EXECUTION_ATTACHMENTS;

      const extensions = Array.isArray(parsed.extensions)
        ? parsed.extensions
            .map((item) => {
              const ext = normalizeExtension(String(item.ext || ''));
              if (!/^\.[a-z0-9][a-z0-9._-]{0,19}$/.test(ext)) return null;
              const inferred = inferAttachmentExtensionDefaults(ext);
              const isDefault = DEFAULT_ATTACHMENT_EXTENSIONS.some((d) => d.ext === ext);
              return {
                ext,
                label: String(item.label || inferred.label).trim().slice(0, 80) || inferred.label,
                mimeType:
                  String(item.mimeType || inferred.mimeType).trim().slice(0, 120) ||
                  inferred.mimeType,
                isBinary:
                  typeof item.isBinary === 'boolean' ? item.isBinary : inferred.isBinary,
                enabled: Boolean(item.enabled),
                isDefault,
              } as AttachmentExtensionRule;
            })
            .filter((x): x is AttachmentExtensionRule => Boolean(x))
        : DEFAULT_ATTACHMENT_EXTENSIONS.map((item) => ({ ...item }));

      return {
        maxFileSizeMb,
        persistExecutionAttachments,
        extensions,
        isCustom: true,
        updatedAt: record.updatedAt ?? null,
      };
    } catch {
      return {
        maxFileSizeMb: DEFAULT_MAX_ATTACHMENT_SIZE_MB,
        persistExecutionAttachments: DEFAULT_PERSIST_EXECUTION_ATTACHMENTS,
        extensions: DEFAULT_ATTACHMENT_EXTENSIONS.map((item) => ({ ...item })),
        isCustom: false,
        updatedAt: null,
      };
    }
  }

  async updateAttachmentsConfig(input: {
    maxFileSizeMb?: number;
    persistExecutionAttachments?: boolean;
    extensions?: Array<{
      ext: string;
      label?: string;
      mimeType?: string;
      isBinary?: boolean;
      enabled: boolean;
    }>;
    resetToDefault?: boolean;
  }): Promise<AttachmentSettingsConfig> {
    if (input.resetToDefault) {
      await this.settingsRepo.delete({ key: ATTACHMENTS_CONFIG_SETTING_KEY });
      return this.getAttachmentsConfig();
    }

    const current = await this.getAttachmentsConfig();
    let nextMaxSize = current.maxFileSizeMb;
    if (input.maxFileSizeMb !== undefined) {
      if (
        !Number.isFinite(input.maxFileSizeMb) ||
        input.maxFileSizeMb < 1 ||
        input.maxFileSizeMb > 200
      ) {
        throw new BadRequestException(
          'O tamanho máximo por anexo deve estar entre 1 MB e 200 MB.',
        );
      }
      nextMaxSize = Math.round(input.maxFileSizeMb);
    }

    const nextPersistExecutionAttachments =
      input.persistExecutionAttachments !== undefined
        ? Boolean(input.persistExecutionAttachments)
        : current.persistExecutionAttachments;

    let nextExtensions = current.extensions;
    if (input.extensions !== undefined) {
      const seen = new Set<string>();
      const validated: AttachmentExtensionRule[] = [];

      for (const raw of input.extensions) {
        const ext = normalizeExtension(String(raw.ext || ''));
        if (!/^\.[a-z0-9][a-z0-9._-]{0,19}$/.test(ext)) {
          throw new BadRequestException(
            `Extensão inválida: "${raw.ext}". Use letras/números iniciando com ponto (ex.: .pdf, .xlsx).`,
          );
        }
        if (seen.has(ext)) {
          throw new BadRequestException(`A extensão "${ext}" foi informada em duplicidade.`);
        }
        seen.add(ext);

        const inferred = inferAttachmentExtensionDefaults(ext);
        const isDefault = DEFAULT_ATTACHMENT_EXTENSIONS.some((d) => d.ext === ext);
        validated.push({
          ext,
          label: String(raw.label || inferred.label).trim().slice(0, 80) || inferred.label,
          mimeType:
            String(raw.mimeType || inferred.mimeType).trim().slice(0, 120) || inferred.mimeType,
          isBinary: typeof raw.isBinary === 'boolean' ? raw.isBinary : inferred.isBinary,
          enabled: Boolean(raw.enabled),
          isDefault,
        });
      }

      nextExtensions = validated;
    }

    const entity = this.settingsRepo.create({
      key: ATTACHMENTS_CONFIG_SETTING_KEY,
      value: JSON.stringify({
        maxFileSizeMb: nextMaxSize,
        persistExecutionAttachments: nextPersistExecutionAttachments,
        extensions: nextExtensions,
      }),
    });
    await this.settingsRepo.save(entity);
    return this.getAttachmentsConfig();
  }

  async previewPrompt(input: {
    promptTemplate?: string;
    credentialIds?: string[];
    channelIds?: string[];
    attachmentIds?: string[];
    repositoryAccessMode?: RepositoryAccessMode;
    defaultRepositoryPermission?: RepositoryPermission;
    repositoryBindings?: Array<{ repositoryId: string; permission?: RepositoryPermission }>;
    automationName?: string;
    automationSlug?: string;
    envelopeOverride?: string;
    artifactsEnabled?: boolean;
    artifactsPublicByDefault?: boolean;
  }) {
    const credIds = (input.credentialIds ?? []).filter(Boolean);
    const creds =
      credIds.length > 0
        ? await this.credsRepo.find({ where: { id: In(credIds) } })
        : [];

    const chIds = (input.channelIds ?? []).filter(Boolean);
    const channels =
      chIds.length > 0
        ? await this.channelsRepo.find({ where: { id: In(chIds) } })
        : [];

    const repositories: PromptRepositoryContext[] = [];
    const repoMode = input.repositoryAccessMode ?? RepositoryAccessMode.NONE;
    if (repoMode === RepositoryAccessMode.ALL) {
      const allReady = await this.codeReposRepo.find({
        where: { status: In([CodeRepositoryStatus.READY, CodeRepositoryStatus.SYNCING]) },
        order: { fullName: 'ASC' },
      });
      const defaultPerm = input.defaultRepositoryPermission ?? RepositoryPermission.READ_ONLY;
      for (const repository of allReady) {
        repositories.push({ repository, permission: defaultPerm });
      }
    } else if (repoMode === RepositoryAccessMode.SELECTED && input.repositoryBindings?.length) {
      const ids = input.repositoryBindings.map((b) => b.repositoryId).filter(Boolean);
      const found = ids.length > 0 ? await this.codeReposRepo.find({ where: { id: In(ids) } }) : [];
      const permMap = new Map(
        input.repositoryBindings.map((b) => [
          b.repositoryId,
          b.permission ?? RepositoryPermission.READ_ONLY,
        ]),
      );
      for (const repository of found) {
        repositories.push({
          repository,
          permission: permMap.get(repository.id) ?? RepositoryPermission.READ_ONLY,
        });
      }
    }

    const attIds = Array.from(new Set((input.attachmentIds ?? []).filter(Boolean)));
    const foundAttachments =
      attIds.length > 0 ? await this.attachmentsRepo.find({ where: { id: In(attIds) } }) : [];
    const previewAttachments: PromptAttachmentContext[] = foundAttachments.map((att) => {
      const isOffice = att.extension === '.xlsx' || att.extension === '.docx';
      return {
        filename: att.filename,
        runtimePath: `$TRG_ATTACHMENTS_DIR/${att.filename}`,
        extractedTextPath: isOffice
          ? `$TRG_ATTACHMENTS_DIR/.extracted/${att.filename}.md`
          : null,
        mimeType: att.mimeType,
        extension: att.extension,
        sizeBytes: att.sizeBytes,
        isBinary: Boolean(att.isBinary),
        origin: att.scope === AttachmentScope.AUTOMATION ? 'AUTOMATION' : 'ADHOC',
      };
    });

    const config = await this.getPromptTemplateConfig();
    const artifactsCfg = input.artifactsEnabled ? await this.getArtifactsConfig() : null;
    const envelope = input.envelopeOverride?.trim() || config.template;

    const { finalPrompt, credentialsContext } = composeFinalPrompt({
      envelopeTemplate: envelope,
      userPrompt: input.promptTemplate || '',
      automationName: input.automationName?.trim() || 'Nova Automação',
      automationSlug: input.automationSlug?.trim() || 'nova-automacao',
      credentials: creds,
      channels,
      repositories,
      attachments: previewAttachments,
      artifactsEnabled: Boolean(input.artifactsEnabled),
      artifactsPublicByDefault: Boolean(input.artifactsEnabled && input.artifactsPublicByDefault),
      artifactExtensions: artifactsCfg?.extensions,
      artifactMaxSizeMb: artifactsCfg?.maxFileSizeMb,
      decryptSecretJson: (payload) =>
        this.cryptoService.decryptJson<Record<string, unknown>>(payload),
    });

    return {
      finalPrompt,
      credentialsContext,
      isCustomEnvelope: config.isCustom,
      credentialCount: creds.length,
      channelCount: channels.length,
      repositoryCount: repositories.length,
      attachmentCount: previewAttachments.length,
    };
  }

  private async readCustomWebhookFilterPresets(): Promise<WebhookFilterPresetItem[]> {
    const record = await this.settingsRepo.findOne({
      where: { key: WEBHOOK_FILTER_PRESETS_SETTING_KEY },
    });
    if (!record?.value) return [];

    try {
      const parsed = JSON.parse(record.value) as unknown;
      if (!Array.isArray(parsed)) return [];
      const items: WebhookFilterPresetItem[] = [];
      for (const raw of parsed) {
        if (!raw || typeof raw !== 'object') continue;
        const obj = raw as Record<string, unknown>;
        const id = String(obj.id || '').trim();
        const title = String(obj.title || '').trim();
        const path = String(obj.path || '').trim();
        const equals = obj.equals !== undefined && obj.equals !== null ? String(obj.equals).trim() : '';
        if (!id || !title || !path || !equals) continue;
        const description =
          String(obj.description || '').trim() ||
          `Aciona quando ${path} é igual a "${equals}"`;
        items.push({
          id,
          title,
          description,
          path,
          equals,
          isBuiltIn: false,
          createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : null,
        });
      }
      return items;
    } catch {
      return [];
    }
  }

  async getWebhookFilterPresets(): Promise<WebhookFilterPresetItem[]> {
    const custom = await this.readCustomWebhookFilterPresets();
    return [
      ...BUILTIN_WEBHOOK_FILTER_PRESETS.map((item) => ({ ...item })),
      ...custom,
    ];
  }

  async createWebhookFilterPreset(input: {
    title: string;
    description?: string;
    path: string;
    equals: string;
  }): Promise<{ preset: WebhookFilterPresetItem; items: WebhookFilterPresetItem[] }> {
    const title = String(input.title || '').trim();
    const path = String(input.path || '').trim();
    const equals = input.equals !== undefined && input.equals !== null ? String(input.equals).trim() : '';
    const rawDescription = String(input.description || '').trim();

    if (title.length < 2 || title.length > 80) {
      throw new BadRequestException('O título do filtro deve ter entre 2 e 80 caracteres.');
    }
    if (!path || path.length > 200) {
      throw new BadRequestException('Informe um caminho JSON válido (máx. 200 caracteres).');
    }
    if (!equals || equals.length > 200) {
      throw new BadRequestException('Informe o valor esperado para o filtro (máx. 200 caracteres).');
    }
    if (rawDescription.length > 180) {
      throw new BadRequestException('A descrição curta deve ter no máximo 180 caracteres.');
    }

    const custom = await this.readCustomWebhookFilterPresets();
    const allExisting = [...BUILTIN_WEBHOOK_FILTER_PRESETS, ...custom];
    const normalizedTitle = title.toLowerCase();
    if (allExisting.some((item) => item.title.trim().toLowerCase() === normalizedTitle)) {
      throw new BadRequestException(`Já existe um filtro pré-definido com o título "${title}".`);
    }

    const preset: WebhookFilterPresetItem = {
      id: crypto.randomUUID(),
      title,
      description: rawDescription || `Aciona quando ${path} é igual a "${equals}"`,
      path,
      equals,
      isBuiltIn: false,
      createdAt: new Date().toISOString(),
    };

    const nextCustom = [...custom, preset];
    const entity = this.settingsRepo.create({
      key: WEBHOOK_FILTER_PRESETS_SETTING_KEY,
      value: JSON.stringify(nextCustom),
    });
    await this.settingsRepo.save(entity);

    return {
      preset,
      items: [
        ...BUILTIN_WEBHOOK_FILTER_PRESETS.map((item) => ({ ...item })),
        ...nextCustom,
      ],
    };
  }

  async deleteWebhookFilterPreset(
    id: string,
  ): Promise<{ deleted: boolean; id: string; items: WebhookFilterPresetItem[] }> {
    const targetId = String(id || '').trim();
    if (
      !targetId ||
      targetId.startsWith('builtin:') ||
      BUILTIN_WEBHOOK_FILTER_PRESETS.some((b) => b.id === targetId)
    ) {
      throw new BadRequestException('Filtros pré-definidos padrão do catálogo não podem ser removidos.');
    }

    const custom = await this.readCustomWebhookFilterPresets();
    const nextCustom = custom.filter((item) => item.id !== targetId);
    if (nextCustom.length === custom.length) {
      throw new NotFoundException('Filtro personalizado não encontrado.');
    }

    if (nextCustom.length === 0) {
      await this.settingsRepo.delete({ key: WEBHOOK_FILTER_PRESETS_SETTING_KEY });
    } else {
      const entity = this.settingsRepo.create({
        key: WEBHOOK_FILTER_PRESETS_SETTING_KEY,
        value: JSON.stringify(nextCustom),
      });
      await this.settingsRepo.save(entity);
    }

    return {
      deleted: true,
      id: targetId,
      items: [
        ...BUILTIN_WEBHOOK_FILTER_PRESETS.map((item) => ({ ...item })),
        ...nextCustom,
      ],
    };
  }
}
