import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, rm } from 'fs/promises';
import * as path from 'path';
import { Repository } from 'typeorm';
import { paginateArray } from '../common/pagination.util';
import { CryptoService } from '../crypto/crypto.service';
import {
  AiProvider,
  AiProviderDriver,
  getProviderConnectionType,
  isApiProviderDriver,
} from '../database/entities';
import { AgyCliDriver } from './agy-cli.driver';
import {
  AiModelInfo,
  AiProviderRuntimeConfig,
  AiProviderStatus,
  IAiProviderDriver,
} from './ai-provider.interface';
import { ClaudeApiDriver } from './claude-api.driver';
import { ClaudeCliDriver } from './claude-cli.driver';
import { CliTerminalAction, CliTerminalService } from './cli-terminal.service';
import { CodexCliDriver } from './codex-cli.driver';
import { DeepSeekApiDriver } from './deepseek-api.driver';
import {
  CreateApiAiProviderDto,
  StartCliTerminalDto,
  TestAiProviderDto,
  UpdateAiProviderDto,
} from './dto/update-ai-provider.dto';
import { GeminiApiDriver } from './gemini-api.driver';
import { OpenAiApiDriver } from './openai-api.driver';

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function maskApiKey(apiKey?: string): string | null {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}...${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

@Injectable()
export class AiProvidersService implements OnModuleInit {
  constructor(
    @InjectRepository(AiProvider)
    private readonly providersRepo: Repository<AiProvider>,
    private readonly agyDriver: AgyCliDriver,
    private readonly claudeDriver: ClaudeCliDriver,
    private readonly codexDriver: CodexCliDriver,
    private readonly geminiApiDriver: GeminiApiDriver,
    private readonly claudeApiDriver: ClaudeApiDriver,
    private readonly openAiApiDriver: OpenAiApiDriver,
    private readonly deepSeekApiDriver: DeepSeekApiDriver,
    private readonly cliTerminalService: CliTerminalService,
    private readonly cryptoService: CryptoService,
  ) {}

  onModuleInit() {
    const isWorkerProcess = process.argv.some((arg) => arg.includes('worker'));
    if (isWorkerProcess) return;

    // Atualiza o cache de status do ambiente em background ao iniciar a API
    void this.scanAll().catch(() => undefined);
  }

  getDriver(driver: AiProviderDriver): IAiProviderDriver {
    switch (driver) {
      case AiProviderDriver.AGY_CLI:
        return this.agyDriver;
      case AiProviderDriver.CLAUDE_CLI:
        return this.claudeDriver;
      case AiProviderDriver.CODEX_CLI:
        return this.codexDriver;
      case AiProviderDriver.GEMINI_API:
        return this.geminiApiDriver;
      case AiProviderDriver.CLAUDE_API:
        return this.claudeApiDriver;
      case AiProviderDriver.OPENAI_API:
        return this.openAiApiDriver;
      case AiProviderDriver.DEEPSEEK_API:
        return this.deepSeekApiDriver;
      default:
        throw new NotFoundException(`Driver de IA "${driver}" ainda não implementado.`);
    }
  }

  getDecryptedConfig(provider: AiProvider): AiProviderRuntimeConfig {
    if (!provider.configEncrypted) return {};
    try {
      const parsed = this.cryptoService.decryptJson<AiProviderRuntimeConfig>(
        provider.configEncrypted,
      );
      return {
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : undefined,
        baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : undefined,
      };
    } catch {
      return {};
    }
  }

  private serializeProvider(p: AiProvider) {
    const rawSettings = (p.settings || {}) as Record<string, unknown>;
    const cachedStatus = rawSettings._cachedStatus as AiProviderStatus | undefined;
    const cachedCatalog = rawSettings._cachedModelCatalog as AiModelInfo[] | undefined;

    const cleanSettings: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawSettings)) {
      if (!k.startsWith('_cached')) {
        cleanSettings[k] = v;
      }
    }

    const modelCatalog: AiModelInfo[] =
      Array.isArray(cachedCatalog) && cachedCatalog.length > 0
        ? cachedCatalog
        : (p.availableModels || []).map((slug) => ({ slug, displayName: slug }));

    const connectionType = getProviderConnectionType(p.driver);
    const config = connectionType === 'API' ? this.getDecryptedConfig(p) : {};
    const hasApiKey = Boolean(config.apiKey?.trim());

    const status: AiProviderStatus = cachedStatus || {
      installed: connectionType === 'API',
      authenticated: false,
      binaryPath: null,
      details:
        connectionType === 'API'
          ? hasApiKey
            ? 'Ainda não validado. Clique em "Verificar Ambiente".'
            : 'Chave de API não configurada.'
          : 'Ainda não verificado. Clique em "Verificar Ambiente".',
    };

    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      driver: p.driver,
      connectionType,
      isEnabled: p.isEnabled,
      defaultModel: p.defaultModel,
      availableModels: p.availableModels,
      modelCatalog,
      settings: cleanSettings,
      hasApiKey: connectionType === 'API' ? hasApiKey : undefined,
      apiKeyHint: connectionType === 'API' ? maskApiKey(config.apiKey) : undefined,
      baseUrl: connectionType === 'API' ? config.baseUrl || null : undefined,
      updatedAt: p.updatedAt,
      status,
    };
  }

  async list(filters?: {
    connectionType?: 'CLI' | 'API';
    authStatus?: string;
    search?: string;
    page?: number | string;
    perPage?: number | string;
  }) {
    const items = await this.providersRepo.find({ order: { createdAt: 'DESC' } });
    const serialized = items.map((p) => this.serializeProvider(p));

    const scoped = filters?.connectionType
      ? serialized.filter((p) => p.connectionType === filters.connectionType)
      : serialized;
    const unfilteredTotal = scoped.length;

    const searchNeedle = filters?.search?.trim().toLowerCase() || '';
    const filtered = scoped.filter((p) => {
      if (searchNeedle) {
        const haystack = [
          p.name,
          p.slug,
          p.defaultModel,
          p.driver,
          p.apiKeyHint,
          p.baseUrl,
          p.status?.version,
          p.status?.binaryPath,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchNeedle)) return false;
      }

      if (filters?.authStatus) {
        const isApi = p.connectionType === 'API';
        const state = isApi
          ? !p.hasApiKey
            ? 'NOT_INSTALLED'
            : p.status?.authenticated
              ? 'AUTHENTICATED'
              : 'UNAUTHENTICATED'
          : !p.status?.installed
            ? 'NOT_INSTALLED'
            : !p.status?.authenticated
              ? 'UNAUTHENTICATED'
              : 'AUTHENTICATED';
        if (state !== filters.authStatus) return false;
      }
      return true;
    });

    return {
      ...paginateArray(filtered, {
        page: filters?.page,
        perPage: filters?.perPage,
      }),
      unfilteredTotal,
    };
  }

  async scanOne(provider: AiProvider) {
    let status: AiProviderStatus = {
      installed: isApiProviderDriver(provider.driver),
      authenticated: false,
      binaryPath: null,
      details: 'Driver não disponível.',
    };
    let modelCatalog: AiModelInfo[] = (provider.availableModels || []).map((slug) => ({
      slug,
      displayName: slug,
    }));

    try {
      const driver = this.getDriver(provider.driver);
      const config = isApiProviderDriver(provider.driver)
        ? this.getDecryptedConfig(provider)
        : undefined;
      status = await driver.getStatus(config);
      if (status.installed && status.authenticated) {
        if (driver.listModelInfos) {
          const infos = await driver.listModelInfos(config);
          if (infos.length > 0) {
            modelCatalog = infos;
            const slugs = infos.map((m) => m.slug);
            provider.availableModels = slugs;
            if (!provider.defaultModel || !slugs.includes(provider.defaultModel)) {
              provider.defaultModel = slugs[0];
            }
          }
        } else {
          const models = await driver.listModels(config);
          if (models.length > 0) {
            provider.availableModels = models;
            modelCatalog = models.map((slug) => ({ slug, displayName: slug }));
            if (!provider.defaultModel || !models.includes(provider.defaultModel)) {
              provider.defaultModel = models[0];
            }
          }
        }
      }
    } catch {
      // ignora erros individuais de scan
    }

    provider.settings = {
      ...(provider.settings || {}),
      _cachedStatus: status,
      _cachedModelCatalog: modelCatalog,
    };
    const saved = await this.providersRepo.save(provider);
    return this.serializeProvider(saved);
  }

  async scanBySlug(slug: string) {
    const provider = await this.findBySlug(slug);
    return this.scanOne(provider);
  }

  async scanAll() {
    const items = await this.providersRepo.find({ order: { createdAt: 'DESC' } });
    await Promise.all(items.map((p) => this.scanOne(p)));
    return this.list();
  }

  async findBySlug(slug: string) {
    const provider = await this.providersRepo.findOne({ where: { slug } });
    if (!provider) {
      throw new NotFoundException(`Provedor "${slug}" não encontrado.`);
    }
    return provider;
  }

  async createApiProvider(dto: CreateApiAiProviderDto) {
    if (!isApiProviderDriver(dto.driver)) {
      throw new BadRequestException('Apenas provedores de API podem ser criados dinamicamente.');
    }

    const name = dto.name.trim();
    const baseSlug = slugify(dto.slug?.trim() || name);
    if (!baseSlug) {
      throw new BadRequestException('Informe um nome ou slug válido para o provedor.');
    }

    const existing = await this.providersRepo.findOne({ where: { slug: baseSlug } });
    if (existing) {
      throw new ConflictException(`Já existe um provedor com o slug "${baseSlug}".`);
    }

    const apiKey = dto.apiKey.trim();
    const baseUrl = dto.baseUrl?.trim() || undefined;
    const configEncrypted = this.cryptoService.encryptJson({
      apiKey,
      ...(baseUrl ? { baseUrl } : {}),
    });

    const initialSettings: Record<string, unknown> = {
      effort: 'medium',
      defaultTimeoutSec: 300,
      enableTools: true,
      maxTurns: 25,
      ...(dto.settings || {}),
    };

    const created = this.providersRepo.create({
      slug: baseSlug,
      name,
      driver: dto.driver,
      isEnabled: true,
      defaultModel: dto.defaultModel?.trim() || null,
      availableModels: [],
      configEncrypted,
      settings: initialSettings,
    });

    const saved = await this.providersRepo.save(created);
    return this.scanOne(saved);
  }

  async update(slug: string, dto: UpdateAiProviderDto) {
    const provider = await this.findBySlug(slug);
    const isApi = isApiProviderDriver(provider.driver);

    if (dto.name !== undefined) provider.name = dto.name.trim();
    if (dto.isEnabled !== undefined) provider.isEnabled = dto.isEnabled;
    if (dto.defaultModel !== undefined) provider.defaultModel = dto.defaultModel.trim() || null;
    if (dto.availableModels !== undefined) provider.availableModels = dto.availableModels;

    if (dto.settings !== undefined) {
      provider.settings = { ...provider.settings, ...dto.settings };
    }
    if (dto.defaultTimeoutSec !== undefined) {
      provider.settings = { ...provider.settings, defaultTimeoutSec: dto.defaultTimeoutSec };
    }

    let apiCredentialsChanged = false;
    if (isApi && (dto.apiKey !== undefined || dto.baseUrl !== undefined)) {
      const current = this.getDecryptedConfig(provider);
      const nextApiKey =
        dto.apiKey !== undefined ? dto.apiKey.trim() || current.apiKey : current.apiKey;
      const nextBaseUrl =
        dto.baseUrl !== undefined ? dto.baseUrl.trim() || undefined : current.baseUrl;

      if (nextApiKey) {
        provider.configEncrypted = this.cryptoService.encryptJson({
          apiKey: nextApiKey,
          ...(nextBaseUrl ? { baseUrl: nextBaseUrl } : {}),
        });
      } else {
        provider.configEncrypted = null;
      }
      apiCredentialsChanged = true;
    }

    const saved = await this.providersRepo.save(provider);

    if (provider.driver === AiProviderDriver.AGY_CLI) {
      const allow = Array.isArray(saved.settings?.permissionsAllow)
        ? (saved.settings.permissionsAllow as string[])
        : [];
      const deny = Array.isArray(saved.settings?.permissionsDeny)
        ? (saved.settings.permissionsDeny as string[])
        : [];
      await this.agyDriver.syncPermissionsToSettingsFile(allow, deny).catch(() => undefined);
    }

    if (apiCredentialsChanged) {
      return this.scanOne(saved);
    }

    return this.serializeProvider(saved);
  }

  async removeApiProvider(slug: string) {
    const provider = await this.findBySlug(slug);
    if (!isApiProviderDriver(provider.driver)) {
      throw new BadRequestException(
        'Provedores binários (CLI) são fixos do sistema e não podem ser removidos.',
      );
    }
    await this.providersRepo.remove(provider);
    return { deleted: true, slug };
  }

  async getStatus(slug: string) {
    const provider = await this.findBySlug(slug);
    const driver = this.getDriver(provider.driver);
    const config = isApiProviderDriver(provider.driver)
      ? this.getDecryptedConfig(provider)
      : undefined;
    return driver.getStatus(config);
  }

  async discoverModels(slug: string) {
    const provider = await this.findBySlug(slug);
    const driver = this.getDriver(provider.driver);
    const config = isApiProviderDriver(provider.driver)
      ? this.getDecryptedConfig(provider)
      : undefined;

    let infos: AiModelInfo[] = [];
    if (driver.listModelInfos) {
      infos = await driver.listModelInfos(config);
    } else {
      const slugs = await driver.listModels(config);
      infos = slugs.map((s) => ({ slug: s, displayName: s }));
    }

    const discovered = infos.map((m) => m.slug);
    if (discovered.length > 0) {
      provider.availableModels = discovered;
      if (!provider.defaultModel || !discovered.includes(provider.defaultModel)) {
        provider.defaultModel = discovered[0];
      }
      provider.settings = {
        ...(provider.settings || {}),
        _cachedModelCatalog: infos,
      };
      await this.providersRepo.save(provider);
    }
    return {
      slug: provider.slug,
      models: provider.availableModels,
      discoveredLive: discovered.length > 0,
    };
  }

  async startTerminalSession(slug: string, userId: string, dto: StartCliTerminalDto) {
    const provider = await this.findBySlug(slug);
    const driver = this.getDriver(provider.driver);

    const action: CliTerminalAction = dto.action;
    let spec;

    if (action === 'install' || action === 'update') {
      if (!driver.getInstallSpec) {
        throw new BadRequestException(
          `O provedor "${provider.name}" não suporta instalação automática de CLI.`,
        );
      }
      spec = driver.getInstallSpec(action === 'update');
    } else if (action === 'login') {
      if (!driver.getLoginSpec) {
        throw new BadRequestException(
          `O provedor "${provider.name}" não suporta autenticação interativa via terminal.`,
        );
      }
      spec = driver.getLoginSpec();
    } else {
      throw new BadRequestException('Ação inválida.');
    }

    return this.cliTerminalService.startSession({
      providerSlug: provider.slug,
      action,
      ownerUserId: userId,
      spec,
      cols: dto.cols,
      rows: dto.rows,
      onComplete: async () => {
        if (action === 'install' && provider.driver === AiProviderDriver.AGY_CLI) {
          const allow = Array.isArray(provider.settings?.permissionsAllow)
            ? (provider.settings.permissionsAllow as string[])
            : [];
          const deny = Array.isArray(provider.settings?.permissionsDeny)
            ? (provider.settings.permissionsDeny as string[])
            : [];
          await this.agyDriver.syncPermissionsToSettingsFile(allow, deny).catch(() => undefined);
        }
        await this.scanBySlug(provider.slug).catch(() => undefined);
      },
    });
  }

  async logoutProvider(slug: string) {
    const provider = await this.findBySlug(slug);
    if (isApiProviderDriver(provider.driver)) {
      provider.configEncrypted = null;
      await this.providersRepo.save(provider);
      return this.scanOne(provider);
    }
    const driver = this.getDriver(provider.driver);
    if (!driver.logout) {
      throw new BadRequestException(`O provedor "${provider.name}" não suporta desconexão.`);
    }
    await driver.logout();
    return this.scanOne(provider);
  }

  async testPrompt(slug: string, dto: TestAiProviderDto) {
    const provider = await this.findBySlug(slug);
    const driver = this.getDriver(provider.driver);
    const isApi = isApiProviderDriver(provider.driver);
    const config = isApi ? this.getDecryptedConfig(provider) : undefined;
    const tmpDir = path.join('/tmp/runs', `ai-test-${slug}-${Date.now()}`);
    await mkdir(tmpDir, { recursive: true, mode: 0o700 });

    const startedAt = Date.now();
    const logs: string[] = [];

    try {
      const prompt =
        dto.prompt?.trim() ||
        'Oi! Responda apenas com "OK" seguido de uma frase curta confirmando que você está operacional.';
      const model = dto.model?.trim() || provider.defaultModel;
      const effort = dto.effort?.trim() || (provider.settings?.effort as string) || 'low';

      const result = await driver.execute({
        prompt,
        model,
        workingDir: tmpDir,
        env: {},
        timeoutSec: 60,
        settings: {
          ...provider.settings,
          effort,
          ...(isApi ? { enableTools: false, maxRetries: 0 } : {}),
        },
        config,
        onLogLine: (line) => logs.push(line),
      });

      return {
        ok: result.status === 'SUCCESS',
        status: result.status,
        modelUsed: model || 'padrão',
        effortUsed: effort,
        responseText: result.responseText,
        tokenUsage: result.tokenUsage ?? null,
        durationMs: Date.now() - startedAt,
        exitCode: result.exitCode,
        logs: logs.slice(-20),
      };
    } finally {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
