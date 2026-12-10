import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, rm } from 'fs/promises';
import * as path from 'path';
import { Repository } from 'typeorm';
import { AiProvider, AiProviderDriver } from '../database/entities';
import { AgyCliDriver } from './agy-cli.driver';
import { AiModelInfo, AiProviderStatus, IAiProviderDriver } from './ai-provider.interface';
import { ClaudeCliDriver } from './claude-cli.driver';
import { CliTerminalAction, CliTerminalService } from './cli-terminal.service';
import { CodexCliDriver } from './codex-cli.driver';
import {
  StartCliTerminalDto,
  TestAiProviderDto,
  UpdateAiProviderDto,
} from './dto/update-ai-provider.dto';

@Injectable()
export class AiProvidersService implements OnModuleInit {
  constructor(
    @InjectRepository(AiProvider)
    private readonly providersRepo: Repository<AiProvider>,
    private readonly agyDriver: AgyCliDriver,
    private readonly claudeDriver: ClaudeCliDriver,
    private readonly codexDriver: CodexCliDriver,
    private readonly cliTerminalService: CliTerminalService,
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
      default:
        throw new NotFoundException(`Driver de IA "${driver}" ainda não implementado.`);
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

    const status: AiProviderStatus = cachedStatus || {
      installed: false,
      authenticated: false,
      binaryPath: null,
      details: 'Ainda não verificado. Clique em "Verificar Ambiente".',
    };

    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      driver: p.driver,
      isEnabled: p.isEnabled,
      defaultModel: p.defaultModel,
      availableModels: p.availableModels,
      modelCatalog,
      settings: cleanSettings,
      updatedAt: p.updatedAt,
      status,
    };
  }

  async list() {
    const items = await this.providersRepo.find({ order: { createdAt: 'DESC' } });
    return items.map((p) => this.serializeProvider(p));
  }

  async scanOne(provider: AiProvider) {
    let status: AiProviderStatus = {
      installed: false,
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
      status = await driver.getStatus();
      if (status.installed && status.authenticated) {
        if (driver.listModelInfos) {
          const infos = await driver.listModelInfos();
          if (infos.length > 0) {
            modelCatalog = infos;
            const slugs = infos.map((m) => m.slug);
            provider.availableModels = slugs;
            if (!provider.defaultModel || !slugs.includes(provider.defaultModel)) {
              provider.defaultModel = slugs[0];
            }
          }
        } else {
          const models = await driver.listModels();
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

  async update(slug: string, dto: UpdateAiProviderDto) {
    const provider = await this.findBySlug(slug);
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

    return this.serializeProvider(saved);
  }

  async getStatus(slug: string) {
    const provider = await this.findBySlug(slug);
    const driver = this.getDriver(provider.driver);
    return driver.getStatus();
  }

  async discoverModels(slug: string) {
    const provider = await this.findBySlug(slug);
    const driver = this.getDriver(provider.driver);

    let infos: AiModelInfo[] = [];
    if (driver.listModelInfos) {
      infos = await driver.listModelInfos();
    } else {
      const slugs = await driver.listModels();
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
        settings: { ...provider.settings, effort },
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
