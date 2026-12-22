import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { writeFile } from 'fs/promises';
import * as path from 'path';
import { In, Repository } from 'typeorm';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import { CryptoService } from '../crypto/crypto.service';
import {
  CodeRepository,
  CodeRepositoryStatus,
  GitProvider,
  GitProviderType,
  RepositoryPermission,
} from '../database/entities';
import {
  GitProviderDriver,
  GitProviderTypeMeta,
  RemoteRepositoryInfo,
} from './drivers/git-provider-driver.interface';
import { GitHubAppDriver } from './drivers/github-app.driver';
import {
  AddRepositoriesDto,
  CreateGitProviderDto,
  DiscoverGitProviderDto,
  UpdateGitProviderDto,
} from './dto/repositories.dto';
import { GitRunnerService } from './git-runner.service';

export const REPOSITORY_OPS_QUEUE = 'repository-operations';

export interface ResolvedExecutionRepository {
  repository: CodeRepository;
  permission: RepositoryPermission;
}

export interface PreparedRepositoryRuntime {
  env: Record<string, string>;
  secretsToRedact: string[];
  repoPathsToPrune: string[];
}

@Injectable()
export class RepositoriesService {
  private readonly logger = new Logger(RepositoriesService.name);
  private readonly drivers = new Map<GitProviderType, GitProviderDriver>();

  constructor(
    @InjectRepository(GitProvider)
    private readonly providersRepo: Repository<GitProvider>,
    @InjectRepository(CodeRepository)
    private readonly reposRepo: Repository<CodeRepository>,
    @InjectQueue(REPOSITORY_OPS_QUEUE)
    private readonly repoOpsQueue: Queue,
    private readonly cryptoService: CryptoService,
    private readonly gitRunner: GitRunnerService,
    private readonly githubAppDriver: GitHubAppDriver,
  ) {
    this.drivers.set(githubAppDriver.type, githubAppDriver);
  }

  getDriver(type: GitProviderType): GitProviderDriver {
    const driver = this.drivers.get(type);
    if (!driver) {
      throw new BadRequestException(`Provedor Git "${type}" não suportado.`);
    }
    return driver;
  }

  listProviderTypes(): GitProviderTypeMeta[] {
    return Array.from(this.drivers.values()).map((d) => ({
      type: d.type,
      label: d.label,
      description: d.description,
      gitHost: d.gitHost,
    }));
  }

  private serializeProvider(provider: GitProvider, repoCount?: number) {
    return {
      id: provider.id,
      providerType: provider.providerType,
      name: provider.name,
      accountLogin: provider.accountLogin,
      accountType: provider.accountType,
      config: provider.config,
      hasSecrets: Boolean(provider.secretsEncrypted),
      isActive: provider.isActive,
      lastTestedAt: provider.lastTestedAt,
      repositoryCount: repoCount ?? provider.repositories?.length ?? 0,
      createdAt: provider.createdAt,
      updatedAt: provider.updatedAt,
    };
  }

  private serializeRepository(repo: CodeRepository) {
    return {
      id: repo.id,
      gitProviderId: repo.gitProviderId,
      gitProvider: repo.gitProvider
        ? {
            id: repo.gitProvider.id,
            providerType: repo.gitProvider.providerType,
            name: repo.gitProvider.name,
            accountLogin: repo.gitProvider.accountLogin,
          }
        : null,
      externalId: repo.externalId,
      fullName: repo.fullName,
      owner: repo.owner,
      name: repo.name,
      slug: repo.slug,
      defaultBranch: repo.defaultBranch,
      isPrivate: repo.isPrivate,
      language: repo.language,
      description: repo.description,
      cloneUrl: repo.cloneUrl,
      webUrl: repo.webUrl,
      localPath: repo.localPath,
      status: repo.status,
      lastError: repo.lastError,
      diskSizeBytes: Number(repo.diskSizeBytes || 0),
      lastCommitSha: repo.lastCommitSha,
      lastCommitMessage: repo.lastCommitMessage,
      lastSyncedAt: repo.lastSyncedAt,
      createdAt: repo.createdAt,
      updatedAt: repo.updatedAt,
    };
  }

  private buildSlug(fullName: string): string {
    return fullName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 170);
  }

  async discoverInstallations(dto: DiscoverGitProviderDto) {
    const driver = this.getDriver(dto.providerType);
    try {
      const installations = await driver.discoverInstallations(dto.config, dto.secrets);
      return { ok: true, installations };
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Falha ao consultar instalações no provedor Git.',
      );
    }
  }

  async listProviders(filters?: {
    providerType?: string;
    accountType?: string;
    search?: string;
    page?: number | string;
    perPage?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
    });

    const qb = this.providersRepo
      .createQueryBuilder('prov')
      .leftJoinAndSelect('prov.repositories', 'repositories')
      .orderBy('prov.createdAt', 'DESC');

    if (filters?.providerType?.trim()) {
      qb.andWhere('CAST(prov.providerType AS text) = :providerType', {
        providerType: filters.providerType.trim(),
      });
    }
    if (filters?.accountType?.trim()) {
      qb.andWhere('prov.accountType = :accountType', {
        accountType: filters.accountType.trim(),
      });
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(prov.name) LIKE :q OR LOWER(COALESCE(prov.accountLogin, '')) LIKE :q OR LOWER(CAST(prov.providerType AS text)) LIKE :q)`,
        { q },
      );
    }

    let effectivePage = page;
    let [providers, total] = await qb.skip(offset).take(perPage).getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (providers.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      providers = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    return buildPaginatedResult(
      providers.map((p) => this.serializeProvider(p)),
      total,
      effectivePage,
      perPage,
    );
  }

  async createProvider(dto: CreateGitProviderDto) {
    const driver = this.getDriver(dto.providerType);
    let testResult;
    try {
      testResult = await driver.testConnection(dto.config, dto.secrets);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Falha ao validar conexão com o provedor Git.',
      );
    }

    const enrichedConfig: Record<string, unknown> = {
      ...dto.config,
      ...(testResult.permissions ? { permissions: testResult.permissions } : {}),
    };

    const provider = this.providersRepo.create({
      providerType: dto.providerType,
      name: dto.name.trim(),
      accountLogin: dto.accountLogin?.trim() || testResult.accountLogin || null,
      accountType: dto.accountType?.trim() || testResult.accountType || null,
      config: enrichedConfig,
      secretsEncrypted: this.cryptoService.encryptJson(dto.secrets),
      isActive: true,
      lastTestedAt: new Date(),
    });

    const saved = await this.providersRepo.save(provider);
    return this.serializeProvider(saved, 0);
  }

  async updateProvider(id: string, dto: UpdateGitProviderDto) {
    const provider = await this.providersRepo.findOne({
      where: { id },
      relations: ['repositories'],
    });
    if (!provider) {
      throw new NotFoundException('Provedor Git não encontrado.');
    }

    const nextConfig = dto.config ? { ...provider.config, ...dto.config } : provider.config;
    const nextSecrets =
      dto.secrets && Object.keys(dto.secrets).length > 0
        ? dto.secrets
        : this.cryptoService.decryptJson<Record<string, unknown>>(provider.secretsEncrypted);

    if (dto.config || (dto.secrets && Object.keys(dto.secrets).length > 0)) {
      const driver = this.getDriver(provider.providerType);
      try {
        const testResult = await driver.testConnection(nextConfig, nextSecrets);
        if (testResult.permissions) {
          nextConfig.permissions = testResult.permissions;
        }
        if (testResult.accountLogin && !dto.accountLogin) {
          provider.accountLogin = testResult.accountLogin;
        }
        if (testResult.accountType && !dto.accountType) {
          provider.accountType = testResult.accountType;
        }
        provider.lastTestedAt = new Date();
      } catch (err) {
        throw new BadRequestException(
          err instanceof Error ? err.message : 'Falha ao validar novas credenciais do provedor Git.',
        );
      }
    }

    if (dto.name !== undefined) provider.name = dto.name.trim();
    if (dto.accountLogin !== undefined) provider.accountLogin = dto.accountLogin.trim() || null;
    if (dto.accountType !== undefined) provider.accountType = dto.accountType.trim() || null;
    if (dto.isActive !== undefined) provider.isActive = dto.isActive;
    provider.config = nextConfig;
    if (dto.secrets && Object.keys(dto.secrets).length > 0) {
      provider.secretsEncrypted = this.cryptoService.encryptJson(dto.secrets);
    }

    const saved = await this.providersRepo.save(provider);
    return this.serializeProvider(saved, provider.repositories?.length ?? 0);
  }

  async testProvider(id: string) {
    const provider = await this.providersRepo.findOne({ where: { id } });
    if (!provider) {
      throw new NotFoundException('Provedor Git não encontrado.');
    }
    const driver = this.getDriver(provider.providerType);
    const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
      provider.secretsEncrypted,
    );

    try {
      const result = await driver.testConnection(provider.config, secrets);
      if (result.permissions) {
        provider.config = { ...provider.config, permissions: result.permissions };
      }
      if (result.accountLogin) provider.accountLogin = result.accountLogin;
      if (result.accountType) provider.accountType = result.accountType;
      provider.lastTestedAt = new Date();
      await this.providersRepo.save(provider);
      return result;
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Erro ao testar conexão com o provedor Git.',
      };
    }
  }

  async deleteProvider(id: string) {
    const provider = await this.providersRepo.findOne({
      where: { id },
      relations: ['repositories'],
    });
    if (!provider) {
      throw new NotFoundException('Provedor Git não encontrado.');
    }

    // Remove arquivos locais dos repositórios associados antes de apagar o provedor
    for (const repo of provider.repositories ?? []) {
      await this.gitRunner.removeRepositoryDir(repo.localPath).catch(() => undefined);
    }

    await this.providersRepo.remove(provider);
    return { deleted: true };
  }

  async listRemoteRepositories(providerId: string) {
    const provider = await this.providersRepo.findOne({ where: { id: providerId } });
    if (!provider) {
      throw new NotFoundException('Provedor Git não encontrado.');
    }

    const driver = this.getDriver(provider.providerType);
    const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
      provider.secretsEncrypted,
    );

    let remoteRepos: RemoteRepositoryInfo[];
    try {
      remoteRepos = await driver.listRemoteRepositories(provider.config, secrets);
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Falha ao listar repositórios remotos.',
      );
    }

    const existing = await this.reposRepo.find({
      where: { gitProviderId: provider.id },
      select: ['id', 'externalId', 'status'],
    });
    const existingByExternal = new Map(existing.map((r) => [r.externalId, r]));

    return remoteRepos.map((repo) => {
      const local = existingByExternal.get(repo.externalId);
      return {
        ...repo,
        alreadyAdded: Boolean(local),
        localId: local?.id ?? null,
        localStatus: local?.status ?? null,
      };
    });
  }

  async listRepositories(filters?: {
    status?: string;
    visibility?: string;
    providerId?: string;
    search?: string;
    page?: number | string;
    perPage?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
    });

    const qb = this.reposRepo
      .createQueryBuilder('repo')
      .leftJoinAndSelect('repo.gitProvider', 'gitProvider')
      .orderBy('repo.fullName', 'ASC');

    if (
      filters?.status &&
      Object.values(CodeRepositoryStatus).includes(filters.status as CodeRepositoryStatus)
    ) {
      qb.andWhere('repo.status = :status', { status: filters.status });
    }
    if (filters?.visibility === 'PRIVATE') {
      qb.andWhere('repo.isPrivate = true');
    } else if (filters?.visibility === 'PUBLIC') {
      qb.andWhere('repo.isPrivate = false');
    }
    if (filters?.providerId?.trim()) {
      qb.andWhere('repo.gitProviderId = :providerId', {
        providerId: filters.providerId.trim(),
      });
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(repo.fullName) LIKE :q OR LOWER(repo.slug) LIKE :q OR LOWER(repo.localPath) LIKE :q OR LOWER(repo.defaultBranch) LIKE :q OR LOWER(COALESCE(repo.language, '')) LIKE :q)`,
        { q },
      );
    }

    const [[pagedItems, total], summaryRaw] = await Promise.all([
      qb.skip(offset).take(perPage).getManyAndCount(),
      this.reposRepo
        .createQueryBuilder('r')
        .select('COUNT(r.id)', 'totalCount')
        .addSelect(
          `SUM(CASE WHEN r.status = '${CodeRepositoryStatus.READY}' THEN 1 ELSE 0 END)`,
          'readyCount',
        )
        .addSelect('COALESCE(SUM(r.diskSizeBytes), 0)', 'totalDiskBytes')
        .getRawOne<{
          totalCount: string;
          readyCount: string;
          totalDiskBytes: string;
        }>(),
    ]);

    let effectivePage = page;
    let finalItems = pagedItems;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (finalItems.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      finalItems = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    return {
      ...buildPaginatedResult(
        finalItems.map((r) => this.serializeRepository(r)),
        total,
        effectivePage,
        perPage,
      ),
      summary: {
        totalCount: parseInt(summaryRaw?.totalCount || '0', 10) || 0,
        readyCount: parseInt(summaryRaw?.readyCount || '0', 10) || 0,
        totalDiskBytes: Number(summaryRaw?.totalDiskBytes || 0) || 0,
        baseDir: this.gitRunner.baseDir,
      },
    };
  }

  async addRepositories(dto: AddRepositoriesDto) {
    const provider = await this.providersRepo.findOne({ where: { id: dto.gitProviderId } });
    if (!provider) {
      throw new NotFoundException('Provedor Git não encontrado.');
    }

    const driver = this.getDriver(provider.providerType);
    const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
      provider.secretsEncrypted,
    );
    const remoteRepos = await driver.listRemoteRepositories(provider.config, secrets);
    const remoteMap = new Map(remoteRepos.map((r) => [r.externalId, r]));

    const existing = await this.reposRepo.find({
      where: {
        gitProviderId: provider.id,
        externalId: In(dto.externalIds),
      },
    });
    const existingSet = new Set(existing.map((e) => e.externalId));

    const created: CodeRepository[] = [];
    for (const extId of Array.from(new Set(dto.externalIds))) {
      if (existingSet.has(extId)) continue;
      const remote = remoteMap.get(extId);
      if (!remote) continue;

      const baseSlug = this.buildSlug(remote.fullName);
      let slug = baseSlug;
      let suffix = 2;
      while (await this.reposRepo.findOne({ where: { slug } })) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      const localPath = this.gitRunner.buildSafeLocalPath(remote.owner, remote.name);

      const entity = this.reposRepo.create({
        gitProviderId: provider.id,
        externalId: remote.externalId,
        fullName: remote.fullName,
        owner: remote.owner,
        name: remote.name,
        slug,
        defaultBranch: remote.defaultBranch,
        isPrivate: remote.isPrivate,
        language: remote.language,
        description: remote.description,
        cloneUrl: remote.cloneUrl,
        webUrl: remote.webUrl,
        localPath,
        status: CodeRepositoryStatus.PENDING,
        lastError: null,
        diskSizeBytes: '0',
      });

      const saved = await this.reposRepo.save(entity);
      created.push(saved);

      await this.repoOpsQueue.add(
        'clone',
        { repositoryId: saved.id },
        { removeOnComplete: 50, removeOnFail: 50 },
      );
    }

    return {
      addedCount: created.length,
      items: created.map((r) => this.serializeRepository(r)),
    };
  }

  async syncRepository(id: string) {
    const repo = await this.reposRepo.findOne({ where: { id } });
    if (!repo) {
      throw new NotFoundException('Repositório não encontrado.');
    }
    if (
      repo.status === CodeRepositoryStatus.CLONING ||
      repo.status === CodeRepositoryStatus.SYNCING ||
      repo.status === CodeRepositoryStatus.DELETING
    ) {
      return { queued: false, status: repo.status };
    }

    repo.status = CodeRepositoryStatus.SYNCING;
    repo.lastError = null;
    await this.reposRepo.save(repo);

    await this.repoOpsQueue.add(
      'sync',
      { repositoryId: repo.id },
      { removeOnComplete: 50, removeOnFail: 50 },
    );

    return { queued: true, id: repo.id };
  }

  async syncAll() {
    const repos = await this.reposRepo.find({
      where: {
        status: In([CodeRepositoryStatus.READY, CodeRepositoryStatus.ERROR]),
      },
    });

    for (const repo of repos) {
      repo.status = CodeRepositoryStatus.SYNCING;
      repo.lastError = null;
      await this.reposRepo.save(repo);
      await this.repoOpsQueue.add(
        'sync',
        { repositoryId: repo.id },
        { removeOnComplete: 50, removeOnFail: 50 },
      );
    }

    return { queuedCount: repos.length };
  }

  async deleteRepository(id: string) {
    const repo = await this.reposRepo.findOne({ where: { id } });
    if (!repo) {
      throw new NotFoundException('Repositório não encontrado.');
    }

    repo.status = CodeRepositoryStatus.DELETING;
    await this.reposRepo.save(repo);

    await this.repoOpsQueue.add(
      'delete',
      { repositoryId: repo.id },
      { removeOnComplete: 50, removeOnFail: 50 },
    );

    return { deleting: true, id: repo.id };
  }

  /**
   * Gera tokens efêmeros escopados (com downscope real READ_ONLY vs READ_WRITE)
   * e configura um git credential helper efêmero para a execução do agente.
   */
  async prepareRuntimeForExecution(
    runDir: string,
    resolvedRepos: ResolvedExecutionRepository[],
    existingEnv: Record<string, string> = {},
  ): Promise<PreparedRepositoryRuntime> {
    const env: Record<string, string> = {};
    const secretsToRedact: string[] = [];
    const repoPathsToPrune: string[] = [];

    const readyRepos = resolvedRepos.filter(
      (item) =>
        item.repository.status === CodeRepositoryStatus.READY ||
        item.repository.status === CodeRepositoryStatus.SYNCING,
    );

    if (readyRepos.length === 0) {
      return { env, secretsToRedact, repoPathsToPrune };
    }

    // Carrega os provedores associados
    const providerIds = Array.from(new Set(readyRepos.map((r) => r.repository.gitProviderId)));
    const providers = await this.providersRepo.find({ where: { id: In(providerIds) } });
    const providerMap = new Map(providers.map((p) => [p.id, p]));

    // Agrupa por (providerId, permission) para emitir o mínimo de tokens com escopo exato
    const groups = new Map<string, ResolvedExecutionRepository[]>();
    for (const item of readyRepos) {
      const key = `${item.repository.gitProviderId}::${item.permission}`;
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
      repoPathsToPrune.push(item.repository.localPath);
    }

    const credentialMap: Record<string, { username: string; password: string }> = {};
    let fallbackGhToken: string | null = null;
    let fallbackGhTokenPriority = 0;

    for (const [, groupItems] of groups.entries()) {
      const first = groupItems[0];
      const provider = providerMap.get(first.repository.gitProviderId);
      if (!provider || !provider.isActive) continue;

      const driver = this.getDriver(provider.providerType);
      const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
        provider.secretsEncrypted,
      );

      try {
        const repoNames = groupItems.map((g) => g.repository.name);
        const scopedToken = await driver.generateAccessToken(provider.config, secrets, {
          repoNames: repoNames.length <= 100 ? repoNames : undefined,
          permission: first.permission,
        });

        secretsToRedact.push(scopedToken.token);

        for (const item of groupItems) {
          const mapKey = `${scopedToken.host.toLowerCase()}/${item.repository.fullName.toLowerCase()}`;
          credentialMap[mapKey] = {
            username: scopedToken.username,
            password: scopedToken.token,
          };
        }

        // Define GH_TOKEN fallback para GitHub CLI (preferindo READ_ONLY por segurança em cenários mistos)
        if (provider.providerType === GitProviderType.GITHUB_APP) {
          const priority = first.permission === RepositoryPermission.READ_ONLY ? 2 : 1;
          if (!fallbackGhToken || priority > fallbackGhTokenPriority) {
            fallbackGhToken = scopedToken.token;
            fallbackGhTokenPriority = priority;
          }
        }
      } catch (err) {
        this.logger.warn(
          `Não foi possível gerar token efêmero para o provedor "${provider.name}": ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    if (Object.keys(credentialMap).length > 0) {
      const credsFile = path.join(runDir, 'git-credentials.json');
      const helperScript = path.join(runDir, 'git-credential-helper.js');

      await writeFile(credsFile, JSON.stringify(credentialMap), { mode: 0o600 });

      const helperSource = [
        '#!/usr/bin/env node',
        'const fs = require("fs");',
        'if (process.argv[2] !== "get") process.exit(0);',
        'let input = "";',
        'process.stdin.setEncoding("utf8");',
        'process.stdin.on("data", (chunk) => { input += chunk; });',
        'process.stdin.on("end", () => {',
        '  const attrs = {};',
        '  for (const line of input.split(/\\r?\\n/)) {',
        '    const idx = line.indexOf("=");',
        '    if (idx > 0) attrs[line.slice(0, idx)] = line.slice(idx + 1);',
        '  }',
        '  const host = String(attrs.host || "").toLowerCase();',
        '  const rawPath = String(attrs.path || "").replace(/^\\/+/, "").replace(/\\.git$/i, "").toLowerCase();',
        '  const key = `${host}/${rawPath}`;',
        `  const map = JSON.parse(fs.readFileSync(${JSON.stringify(credsFile)}, "utf8"));`,
        '  const entry = map[key];',
        '  if (entry) {',
        '    process.stdout.write(`username=${entry.username}\\npassword=${entry.password}\\n\\n`);',
        '  }',
        '});',
        '',
      ].join('\n');

      await writeFile(helperScript, helperSource, { mode: 0o700 });

      env.GIT_TERMINAL_PROMPT = '0';
      env.GIT_CONFIG_COUNT = '2';
      env.GIT_CONFIG_KEY_0 = 'credential.useHttpPath';
      env.GIT_CONFIG_VALUE_0 = 'true';
      env.GIT_CONFIG_KEY_1 = 'credential.helper';
      env.GIT_CONFIG_VALUE_1 = helperScript;
    }

    if (fallbackGhToken && !existingEnv.GH_TOKEN) {
      env.GH_TOKEN = fallbackGhToken;
    }

    env.TRG_REPOS_DIR = this.gitRunner.baseDir;
    env.TRG_REPOS_JSON = JSON.stringify(
      readyRepos.map((item) => ({
        slug: item.repository.slug,
        fullName: item.repository.fullName,
        defaultBranch: item.repository.defaultBranch,
        localPath: item.repository.localPath,
        permission: item.permission,
      })),
    );

    for (const item of readyRepos) {
      const envKey = `TRG_REPO_${item.repository.slug.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}_DIR`;
      env[envKey] = item.repository.localPath;
    }

    return { env, secretsToRedact, repoPathsToPrune };
  }

  async pruneWorktreesForPaths(paths: string[]): Promise<void> {
    for (const localPath of paths) {
      await this.gitRunner.pruneWorktrees(localPath).catch(() => undefined);
    }
  }
}
