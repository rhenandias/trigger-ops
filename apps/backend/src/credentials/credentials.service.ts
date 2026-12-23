import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ChildProcess, execFile, spawn } from 'child_process';
import { chmod, mkdir, rm, stat, writeFile } from 'fs/promises';
import * as http from 'http';
import * as https from 'https';
import * as net from 'net';
import * as path from 'path';
import { Client as PgClient } from 'pg';
import { Repository } from 'typeorm';
import { promisify } from 'util';
import {
  buildPaginatedResult,
  normalizePagination,
} from '../common/pagination.util';
import { CryptoService } from '../crypto/crypto.service';
import {
  Credential,
  CredentialTestStatus,
  CredentialType,
} from '../database/entities';
import {
  CREDENTIAL_TYPE_SCHEMAS,
  extractUniqueCustomEnvKeys,
  normalizeDatadogSite,
  normalizeGrafanaBaseUrl,
  normalizeN8nBaseUrl,
  parseCustomEnvText,
  parsePostgresConnectionUri,
} from './credential-schemas';
import { CreateCredentialDto, UpdateCredentialDto } from './dto/credential.dto';

const execFileAsync = promisify(execFile);

function escapePgPassField(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
}

function sanitizeEnvIdentifier(slug: string): string {
  return slug.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
}

function allocateEphemeralPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Falha ao alocar porta local para o túnel SSH.')));
        return;
      }
      const { port } = addr;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function terminateChildProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.killed) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    child.once('exit', done);
    child.once('error', done);
    try {
      child.kill('SIGTERM');
    } catch {
      done();
      return;
    }
    setTimeout(() => {
      if (!settled && child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // processo já encerrado
        }
      }
      done();
    }, 900);
  });
}

export interface ResolvedPostgresConnection {
  connectionMode: 'fields' | 'uri';
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  sslMode: string;
  defaultSchema: string;
  readOnly: boolean;
  useSshTunnel: boolean;
  sshCredentialId: string | null;
  extraParams: Record<string, string>;
}

export function resolvePostgresConnectionConfig(
  metadata: Record<string, unknown> | undefined,
  secrets: Record<string, unknown> | undefined,
): ResolvedPostgresConnection {
  const meta = metadata ?? {};
  const sec = secrets ?? {};
  const connectionMode = String(meta.connectionMode || 'fields') === 'uri' ? 'uri' : 'fields';
  const readOnly = String(meta.readOnly ?? 'true') !== 'false';
  const useSshTunnel = String(meta.useSshTunnel || 'false') === 'true';
  const sshCredentialId = useSshTunnel
    ? String(meta.sshCredentialId || '').trim() || null
    : null;

  if (connectionMode === 'uri') {
    const rawUri = String(sec.connectionString || '').trim();
    if (!rawUri) {
      throw new Error(
        'String de conexão PostgreSQL ausente no cofre desta credencial.',
      );
    }
    const parsed = parsePostgresConnectionUri(rawUri);
    return {
      connectionMode: 'uri',
      host: parsed.host,
      port: parsed.port,
      database: parsed.database,
      username: parsed.username,
      password: parsed.password,
      sslMode: parsed.sslMode || 'prefer',
      defaultSchema: String(meta.defaultSchema || 'public').trim() || 'public',
      readOnly,
      useSshTunnel,
      sshCredentialId,
      extraParams: parsed.extraParams,
    };
  }

  const host = String(meta.host || '').trim();
  const port = parseInt(String(meta.port || '5432'), 10) || 5432;
  const database = String(meta.database || 'postgres').trim() || 'postgres';
  const username = String(meta.username || '').trim();
  const password = String(sec.password ?? '');
  const sslMode = String(meta.sslMode || 'prefer').trim() || 'prefer';
  const defaultSchema = String(meta.defaultSchema || 'public').trim() || 'public';

  return {
    connectionMode: 'fields',
    host,
    port,
    database,
    username,
    password,
    sslMode,
    defaultSchema,
    readOnly,
    useSshTunnel,
    sshCredentialId,
    extraParams: {},
  };
}

function httpGetWithTlsOption(
  rawUrl: string,
  options: {
    headers?: Record<string, string>;
    allowInsecureTls?: boolean;
    timeoutMs?: number;
    maxRedirects?: number;
  },
): Promise<{ status: number; ok: boolean; body: string; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 5;

  const requestOnce = (
    targetUrl: string,
    redirectsRemaining: number,
    headers?: Record<string, string>,
  ): Promise<{ status: number; ok: boolean; body: string; finalUrl: string }> =>
    new Promise((resolve, reject) => {
      const parsed = new URL(targetUrl);
      const isHttps = parsed.protocol === 'https:';
      const lib = isHttps ? https : http;
      const req = lib.request(
        parsed,
        {
          method: 'GET',
          headers,
          timeout: options.timeoutMs ?? 10000,
          ...(isHttps && options.allowInsecureTls ? { rejectUnauthorized: false } : {}),
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const location = res.headers.location;

          if (
            [301, 302, 303, 307, 308].includes(status) &&
            location &&
            redirectsRemaining > 0
          ) {
            res.resume();
            const nextUrl = new URL(location, parsed);
            const forwardedHeaders =
              nextUrl.origin === parsed.origin ? headers : undefined;
            resolve(
              requestOnce(nextUrl.toString(), redirectsRemaining - 1, forwardedHeaders),
            );
            return;
          }

          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            resolve({
              status,
              ok: status >= 200 && status < 300,
              body: Buffer.concat(chunks).toString('utf8'),
              finalUrl: parsed.toString(),
            });
          });
        },
      );
      req.on('timeout', () => {
        req.destroy(
          new Error(`Timeout após ${(options.timeoutMs ?? 10000) / 1000}s em ${targetUrl}`),
        );
      });
      req.on('error', reject);
      req.end();
    });

  return requestOnce(rawUrl, maxRedirects, options.headers);
}

export interface PreparedRuntimeCredentials {
  env: Record<string, string>;
  secretsToRedact: string[];
  cleanup: () => Promise<void>;
}

@Injectable()
export class CredentialsService {
  constructor(
    @InjectRepository(Credential)
    private readonly credentialsRepo: Repository<Credential>,
    private readonly cryptoService: CryptoService,
  ) {}

  getSchemas() {
    return CREDENTIAL_TYPE_SCHEMAS;
  }

  decryptSecretPayload(secretEncrypted: string): Record<string, unknown> {
    return this.cryptoService.decryptJson<Record<string, unknown>>(secretEncrypted);
  }

  private sanitize(cred: Credential) {
    let customEnvPayload:
      | {
          envKeys: string[];
          envVars: Array<{ key: string; value: string }>;
          envText: string;
        }
      | undefined;

    if (cred.type === CredentialType.CUSTOM_ENV) {
      let envText = '';
      let envVars: Array<{ key: string; value: string }> = [];
      let envKeys: string[] = [];

      if (cred.secretEncrypted) {
        try {
          const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
            cred.secretEncrypted,
          );
          envText = String(secrets?.envText ?? '');
          envVars = parseCustomEnvText(envText);
          envKeys = Array.from(new Set(envVars.map((item) => item.key)));
        } catch {
          envKeys = Array.isArray(cred.metadata?.envKeys)
            ? cred.metadata.envKeys.map((k) => String(k ?? '').trim()).filter(Boolean)
            : [];
        }
      }

      customEnvPayload = {
        envKeys,
        envVars,
        envText,
      };
    }

    return {
      id: cred.id,
      slug: cred.slug,
      name: cred.name,
      type: cred.type,
      tags: cred.tags,
      metadata: cred.metadata,
      ...(customEnvPayload ?? {}),
      lastTestedAt: cred.lastTestedAt,
      lastTestStatus: cred.lastTestStatus,
      createdAt: cred.createdAt,
      updatedAt: cred.updatedAt,
    };
  }

  async list(filters?: {
    type?: CredentialType;
    testStatus?: string;
    search?: string;
    page?: number | string;
    perPage?: number | string;
  }) {
    const { page, perPage, offset } = normalizePagination({
      page: filters?.page,
      perPage: filters?.perPage,
    });

    const qb = this.credentialsRepo
      .createQueryBuilder('cred')
      .orderBy('cred.createdAt', 'DESC');

    if (
      filters?.type &&
      Object.values(CredentialType).includes(filters.type)
    ) {
      qb.andWhere('cred.type = :type', { type: filters.type });
    }
    if (
      filters?.testStatus &&
      Object.values(CredentialTestStatus).includes(
        filters.testStatus as CredentialTestStatus,
      )
    ) {
      qb.andWhere('cred.lastTestStatus = :testStatus', {
        testStatus: filters.testStatus,
      });
    }
    if (filters?.search?.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      qb.andWhere(
        `(LOWER(cred.name) LIKE :q OR LOWER(cred.slug) LIKE :q OR LOWER(CAST(cred.type AS text)) LIKE :q)`,
        { q },
      );
    }

    let effectivePage = page;
    let [items, total] = await qb.skip(offset).take(perPage).getManyAndCount();
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    if (items.length === 0 && total > 0 && page > totalPages) {
      effectivePage = totalPages;
      items = await qb
        .skip((effectivePage - 1) * perPage)
        .take(perPage)
        .getMany();
    }

    return buildPaginatedResult(
      items.map((c) => this.sanitize(c)),
      total,
      effectivePage,
      perPage,
    );
  }

  async findOne(id: string) {
    const cred = await this.credentialsRepo.findOne({ where: { id } });
    if (!cred) {
      throw new NotFoundException('Credencial não encontrada.');
    }
    return this.sanitize(cred);
  }

  private async validateAndNormalizeMetadata(
    type: CredentialType,
    rawMetadata: Record<string, unknown>,
    secrets: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    if (type === CredentialType.CUSTOM_ENV) {
      const rawEnvText = String(secrets.envText ?? '');
      const envKeys = extractUniqueCustomEnvKeys(rawEnvText);
      if (envKeys.length === 0) {
        throw new BadRequestException(
          'Informe ao menos uma variável de ambiente válida no formato CHAVE=VALOR.',
        );
      }
      return {
        ...rawMetadata,
        envKeys,
      };
    }

    if (type !== CredentialType.POSTGRESQL) {
      return rawMetadata;
    }

    const meta: Record<string, unknown> = { ...rawMetadata };
    const connectionMode = String(meta.connectionMode || 'fields') === 'uri' ? 'uri' : 'fields';
    const readOnly = String(meta.readOnly ?? 'true') !== 'false' ? 'true' : 'false';
    const useSshTunnel = String(meta.useSshTunnel || 'false') === 'true' ? 'true' : 'false';

    meta.connectionMode = connectionMode;
    meta.readOnly = readOnly;
    meta.useSshTunnel = useSshTunnel;

    if (useSshTunnel === 'true') {
      const sshId = String(meta.sshCredentialId || '').trim();
      if (!sshId) {
        throw new BadRequestException(
          'Selecione uma credencial SSH para habilitar o túnel SSH.',
        );
      }
      const sshCred = await this.credentialsRepo.findOne({ where: { id: sshId } });
      if (!sshCred || sshCred.type !== CredentialType.SSH) {
        throw new BadRequestException(
          'A credencial SSH selecionada não foi encontrada ou não é do tipo SSH.',
        );
      }
      meta.sshCredentialId = sshCred.id;
      meta.sshCredentialSlug = sshCred.slug;
      meta.sshCredentialName = sshCred.name;
    } else {
      delete meta.sshCredentialId;
      delete meta.sshCredentialSlug;
      delete meta.sshCredentialName;
    }

    if (connectionMode === 'uri') {
      const rawUri = String(secrets.connectionString || '').trim();
      if (!rawUri) {
        throw new BadRequestException(
          'Informe a string de conexão PostgreSQL (ex.: postgresql://usuario:senha@host:5432/banco).',
        );
      }
      let parsed;
      try {
        parsed = parsePostgresConnectionUri(rawUri);
      } catch (err) {
        throw new BadRequestException(
          err instanceof Error ? err.message : 'String de conexão PostgreSQL inválida.',
        );
      }
      meta.host = parsed.host;
      meta.port = String(parsed.port);
      meta.database = parsed.database;
      meta.username = parsed.username;
      meta.sslMode = parsed.sslMode;
      delete meta.connectionString;
      delete meta.password;
    } else {
      const host = String(meta.host || '').trim();
      const database = String(meta.database || '').trim();
      const username = String(meta.username || '').trim();
      const portNum = parseInt(String(meta.port || '5432'), 10);
      const defaultSchema = String(meta.defaultSchema || 'public').trim() || 'public';

      if (!host) {
        throw new BadRequestException('Informe o Host do banco PostgreSQL.');
      }
      if (!database) {
        throw new BadRequestException('Informe o nome do banco de dados (Database).');
      }
      if (!username) {
        throw new BadRequestException('Informe o usuário do banco PostgreSQL.');
      }
      if (!Number.isFinite(portNum) || portNum < 1 || portNum > 65535) {
        throw new BadRequestException('Informe uma porta TCP válida (1 a 65535).');
      }
      if (!/^[a-zA-Z_][a-zA-Z0-9_$]*$/.test(defaultSchema)) {
        throw new BadRequestException(
          `Schema padrão inválido ("${defaultSchema}"). Use um identificador SQL simples (ex.: public).`,
        );
      }

      meta.host = host;
      meta.port = String(portNum);
      meta.database = database;
      meta.username = username;
      meta.sslMode = String(meta.sslMode || 'prefer').trim() || 'prefer';
      meta.defaultSchema = defaultSchema;
      delete meta.password;
      delete meta.connectionString;
    }

    return meta;
  }

  async create(dto: CreateCredentialDto) {
    const slug = dto.slug.trim().toLowerCase();
    const existing = await this.credentialsRepo.findOne({ where: { slug } });
    if (existing) {
      throw new ConflictException(`Já existe uma credencial com o slug "${slug}".`);
    }

    const secretsPayload = dto.secrets ?? {};
    const normalizedMetadata = await this.validateAndNormalizeMetadata(
      dto.type,
      dto.metadata ?? {},
      secretsPayload,
    );

    const secretEncrypted = this.cryptoService.encryptJson(secretsPayload);
    const entity = this.credentialsRepo.create({
      slug,
      name: dto.name.trim(),
      type: dto.type,
      tags: (dto.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
      metadata: normalizedMetadata,
      secretEncrypted,
      lastTestStatus: CredentialTestStatus.UNTESTED,
    });

    const saved = await this.credentialsRepo.save(entity);
    return this.sanitize(saved);
  }

  async update(id: string, dto: UpdateCredentialDto) {
    const cred = await this.credentialsRepo.findOne({ where: { id } });
    if (!cred) {
      throw new NotFoundException('Credencial não encontrada.');
    }

    if (dto.slug !== undefined) {
      const nextSlug = dto.slug.trim().toLowerCase();
      if (nextSlug !== cred.slug) {
        const existing = await this.credentialsRepo.findOne({ where: { slug: nextSlug } });
        if (existing && existing.id !== cred.id) {
          throw new ConflictException(`Já existe uma credencial com o slug "${nextSlug}".`);
        }
        cred.slug = nextSlug;
      }
    }

    if (dto.name !== undefined) cred.name = dto.name.trim();
    if (dto.tags !== undefined) {
      cred.tags = dto.tags.map((t) => t.trim().toLowerCase()).filter(Boolean);
    }

    const currentSecrets = this.cryptoService.decryptJson<Record<string, unknown>>(
      cred.secretEncrypted,
    );
    const mergedSecrets = { ...currentSecrets };
    if (dto.secrets !== undefined) {
      for (const [k, v] of Object.entries(dto.secrets)) {
        if (v !== undefined && v !== '') {
          mergedSecrets[k] = v;
        }
      }
    }

    const candidateMetadata =
      dto.metadata !== undefined ? { ...cred.metadata, ...dto.metadata } : { ...cred.metadata };

    if (dto.metadata !== undefined || dto.secrets !== undefined) {
      cred.metadata = await this.validateAndNormalizeMetadata(
        cred.type,
        candidateMetadata,
        mergedSecrets,
      );
    }

    if (dto.secrets !== undefined) {
      cred.secretEncrypted = this.cryptoService.encryptJson(mergedSecrets);
    }

    const saved = await this.credentialsRepo.save(cred);
    return this.sanitize(saved);
  }

  async remove(id: string) {
    const cred = await this.credentialsRepo.findOne({ where: { id } });
    if (!cred) {
      throw new NotFoundException('Credencial não encontrada.');
    }
    const suffix = `__del_${Date.now()}`;
    cred.slug = `${cred.slug.slice(0, Math.max(1, 100 - suffix.length))}${suffix}`;
    await this.credentialsRepo.save(cred);
    await this.credentialsRepo.softDelete(cred.id);
    return { deleted: true, id };
  }

  async testConnection(id: string) {
    const cred = await this.credentialsRepo.findOne({ where: { id } });
    if (!cred) {
      throw new NotFoundException('Credencial não encontrada.');
    }

    const tmpDir = path.join('/tmp/runs', `test-${cred.id}-${Date.now()}`);
    await mkdir(tmpDir, { recursive: true });

    let ok = false;
    let message = '';
    let prepared: PreparedRuntimeCredentials | null = null;

    try {
      prepared = await this.prepareRuntime(tmpDir, [cred]);
      const env = { ...process.env, ...prepared.env };

      if (cred.type === CredentialType.SSH) {
        const sshConfigPath = prepared.env.TRG_SSH_CONFIG;
        const usesAskPass = Boolean(prepared.env.SSH_ASKPASS);
        const sshArgs = [
          '-F',
          sshConfigPath,
          '-o',
          usesAskPass ? 'BatchMode=no' : 'BatchMode=yes',
          ...(usesAskPass ? ['-o', 'NumberOfPasswordPrompts=1'] : []),
          '-o',
          'ConnectTimeout=8',
          cred.slug,
          'echo OK && hostname',
        ];
        const stdout = await this.runDetachedCommand('ssh', sshArgs, env, 12000);
        ok = stdout.includes('OK');
        message = `Conectado via SSH (${stdout.trim().replace(/\n/g, ' — ')})`;
      } else if (cred.type === CredentialType.POSTGRESQL) {
        const pgResult = await this.testPostgresRuntime(cred, env);
        ok = true;
        message = pgResult.message;
        if (pgResult.detectedVersion) {
          cred.metadata = {
            ...cred.metadata,
            detectedVersion: pgResult.detectedVersion,
          };
        }
      } else if (cred.type === CredentialType.AWS_CLI) {
        const { stdout } = await execFileAsync(
          'aws',
          ['sts', 'get-caller-identity', '--output', 'json'],
          { env, timeout: 12000 },
        );
        const identity = JSON.parse(stdout);
        ok = true;
        message = `AWS autenticado: ${identity.Arn || identity.Account}`;
      } else if (cred.type === CredentialType.GITHUB_CLI) {
        const { stdout } = await execFileAsync(
          'gh',
          ['api', 'user', '--jq', '.login'],
          { env, timeout: 12000 },
        );
        ok = stdout.trim().length > 0;
        message = `GitHub autenticado como @${stdout.trim()}`;
      } else if (cred.type === CredentialType.SUPABASE_CLI) {
        const { stdout } = await execFileAsync(
          'supabase',
          ['projects', 'list'],
          { env: { ...env, HOME: tmpDir }, timeout: 15000 },
        );
        ok = true;
        message = `Supabase CLI autenticado (${stdout.split('\n').length} linhas retornadas)`;
      } else if (cred.type === CredentialType.UPTIME_KUMA) {
        const baseUrl = String(cred.metadata?.baseUrl || '').trim().replace(/\/$/, '');
        const allowInsecureTls = String(cred.metadata?.allowInsecureTls || '') === 'true';
        const apiKey = (env.UPTIME_KUMA_API_KEY || '').trim();
        if (!baseUrl) {
          throw new Error('URL do Uptime Kuma não configurada.');
        }

        if (apiKey) {
          const basicPair = apiKey.includes(':') ? apiKey : `:${apiKey}`;
          const authHeader = `Basic ${Buffer.from(basicPair, 'utf8').toString('base64')}`;
          const metricsUrl = `${baseUrl}/metrics`;
          const res = await httpGetWithTlsOption(metricsUrl, {
            headers: { Authorization: authHeader },
            allowInsecureTls,
            timeoutMs: 10000,
          });
          ok = res.ok;
          if (res.ok) {
            const monitorMatches = res.body.match(/^monitor_status\{/gm);
            const countInfo = monitorMatches
              ? ` (${monitorMatches.length} registro(s) de monitor retornados)`
              : '';
            message = `Uptime Kuma autenticado em ${metricsUrl}${countInfo}${allowInsecureTls ? ' (SSL autoassinado permitido)' : ''}`;
          } else if (res.status === 401 || res.status === 403) {
            message = `HTTP ${res.status} em ${metricsUrl} — API Key inválida ou sem permissão.`;
          } else {
            message = `HTTP ${res.status} em ${metricsUrl}`;
          }
        } else {
          const res = await httpGetWithTlsOption(baseUrl, { allowInsecureTls, timeoutMs: 8000 });
          ok = res.ok;
          message = `HTTP ${res.status} em ${baseUrl}${allowInsecureTls ? ' (SSL autoassinado permitido)' : ''}`;
        }
      } else if (cred.type === CredentialType.PORTAINER) {
        const baseUrl = String(cred.metadata?.baseUrl || '').trim().replace(/\/$/, '');
        const allowInsecureTls = String(cred.metadata?.allowInsecureTls || '') === 'true';
        const apiToken = env.PORTAINER_API_TOKEN || '';
        if (!baseUrl) {
          throw new Error('URL do Portainer não configurada.');
        }
        if (!apiToken) {
          throw new Error('Token da API do Portainer não configurado.');
        }
        const endpointUrl = `${baseUrl}/api/endpoints`;
        const res = await httpGetWithTlsOption(endpointUrl, {
          headers: { 'X-API-Key': apiToken },
          allowInsecureTls,
          timeoutMs: 10000,
        });
        if (!res.ok) {
          const snippet = res.body.slice(0, 300);
          ok = false;
          message = `HTTP ${res.status} em ${endpointUrl}${snippet ? `: ${snippet}` : ''}`;
        } else {
          const endpoints = JSON.parse(res.body) as Array<{ Name?: string; Id?: number }>;
          const names = Array.isArray(endpoints)
            ? endpoints
                .map((e) => e.Name || `#${e.Id}`)
                .slice(0, 5)
                .join(', ')
            : '';
          ok = true;
          message = Array.isArray(endpoints)
            ? `Portainer autenticado (${endpoints.length} ambiente(s): ${names || 'nenhum'})`
            : `Portainer autenticado em ${baseUrl}`;
        }
      } else if (cred.type === CredentialType.N8N) {
        const baseUrl = normalizeN8nBaseUrl(String(cred.metadata?.baseUrl || ''));
        const allowInsecureTls = String(cred.metadata?.allowInsecureTls || '') === 'true';
        const apiKey = (env.N8N_API_KEY || '').trim();
        if (!baseUrl) {
          throw new Error('URL do n8n não configurada.');
        }
        if (!apiKey) {
          throw new Error('API Key do n8n não configurada.');
        }
        const endpointUrl = `${baseUrl}/api/v1/workflows?limit=1`;
        const res = await httpGetWithTlsOption(endpointUrl, {
          headers: {
            'X-N8N-API-KEY': apiKey,
            Accept: 'application/json',
          },
          allowInsecureTls,
          timeoutMs: 10000,
        });
        if (!res.ok) {
          const snippet = res.body.slice(0, 300);
          ok = false;
          message =
            res.status === 401 || res.status === 403
              ? `HTTP ${res.status} em ${endpointUrl} — API Key inválida ou API pública do n8n desativada.${snippet ? ` (${snippet})` : ''}`
              : `HTTP ${res.status} em ${endpointUrl}${snippet ? `: ${snippet}` : ''}`;
        } else {
          let detail = '';
          try {
            const parsed = JSON.parse(res.body) as {
              data?: Array<{ name?: string; id?: string }>;
            };
            if (Array.isArray(parsed?.data)) {
              const sample = parsed.data[0]?.name ? ` — ex.: "${parsed.data[0].name}"` : '';
              detail = ` (API v1 operacional${sample})`;
            }
          } catch {
            // Mantém mensagem padrão caso o retorno não seja JSON
          }
          ok = true;
          message = `n8n autenticado em ${baseUrl}${detail}${allowInsecureTls ? ' (SSL autoassinado permitido)' : ''}`;
        }
      } else if (cred.type === CredentialType.DATADOG) {
        const site = normalizeDatadogSite(String(cred.metadata?.site || ''));
        const authMode =
          String(cred.metadata?.authMode || 'pat') === 'legacy_keys' ? 'legacy_keys' : 'pat';
        if (!site) {
          throw new Error('Site do Datadog não configurado (ex.: us5.datadoghq.com).');
        }
        const apiBaseUrl = `https://api.${site}`;

        const extractUserInfo = (rawBody: string): string => {
          try {
            const parsed = JSON.parse(rawBody) as {
              data?: {
                attributes?: { email?: string; handle?: string; name?: string };
              };
            };
            const attrs = parsed?.data?.attributes;
            const label = attrs?.email || attrs?.handle || attrs?.name;
            return label ? ` (${label})` : '';
          } catch {
            return '';
          }
        };

        const isScopedPermissionError = (status: number, rawBody: string): boolean =>
          status === 403 &&
          /lacks required permission|missing.*scope|required_permission/i.test(rawBody);

        if (authMode === 'legacy_keys') {
          const apiKey = (env.DD_API_KEY || '').trim();
          const appKey = (env.DD_APP_KEY || '').trim();
          if (!apiKey) {
            throw new Error('Datadog API Key (DD-API-KEY) não configurada.');
          }
          if (!appKey) {
            throw new Error('Datadog Application Key (DD-APPLICATION-KEY) não configurada.');
          }

          const v1Url = `${apiBaseUrl}/api/v1/validate`;
          const v1Res = await httpGetWithTlsOption(v1Url, {
            headers: {
              'DD-API-KEY': apiKey,
              Accept: 'application/json',
            },
            timeoutMs: 10000,
          });

          if (!v1Res.ok) {
            const snippet = v1Res.body.slice(0, 250);
            ok = false;
            message = `Falha ao validar DD-API-KEY (HTTP ${v1Res.status} em ${v1Url}) — verifique o Site (${site}) e a API Key.${snippet ? ` ${snippet}` : ''}`;
          } else {
            const v2Url = `${apiBaseUrl}/api/v2/current_user`;
            const v2Res = await httpGetWithTlsOption(v2Url, {
              headers: {
                'DD-API-KEY': apiKey,
                'DD-APPLICATION-KEY': appKey,
                Accept: 'application/json',
              },
              timeoutMs: 10000,
            });

            if (v2Res.ok) {
              ok = true;
              message = `Datadog autenticado em api.${site} via API Key + Application Key${extractUserInfo(v2Res.body)}`;
            } else if (isScopedPermissionError(v2Res.status, v2Res.body)) {
              ok = true;
              message = `Datadog autenticado em api.${site} via API Key + Application Key (chaves válidas com escopos restritos)`;
            } else {
              const snippet = v2Res.body.slice(0, 250);
              ok = false;
              message = `DD-API-KEY válida, porém DD-APPLICATION-KEY falhou (HTTP ${v2Res.status} em ${v2Url})${snippet ? `: ${snippet}` : ''}`;
            }
          }
        } else {
          const accessToken = (env.DD_ACCESS_TOKEN || '').trim();
          if (!accessToken) {
            throw new Error('Datadog Access Token (PAT) não configurado.');
          }

          const v2Url = `${apiBaseUrl}/api/v2/current_user`;
          const res = await httpGetWithTlsOption(v2Url, {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'application/json',
            },
            timeoutMs: 10000,
          });

          if (res.ok) {
            ok = true;
            message = `Datadog autenticado em api.${site} via Access Token${extractUserInfo(res.body)}`;
          } else if (isScopedPermissionError(res.status, res.body)) {
            ok = true;
            message = `Datadog autenticado em api.${site} via Access Token (token válido com escopos restritos)`;
          } else {
            const snippet = res.body.slice(0, 250);
            ok = false;
            message =
              res.status === 401 || res.status === 403
                ? `HTTP ${res.status} em ${v2Url} — verifique se o Site (${site}) corresponde à região da conta e se o Access Token está ativo.${snippet ? ` (${snippet})` : ''}`
                : `HTTP ${res.status} em ${v2Url}${snippet ? `: ${snippet}` : ''}`;
          }
        }
      } else if (cred.type === CredentialType.GRAFANA) {
        const baseUrl = normalizeGrafanaBaseUrl(String(cred.metadata?.baseUrl || ''));
        const allowInsecureTls = String(cred.metadata?.allowInsecureTls || '') === 'true';
        const token = (env.GRAFANA_TOKEN || '').trim();
        if (!baseUrl) {
          throw new Error('URL do Grafana não configurada.');
        }
        if (!token) {
          throw new Error('Service Account Token do Grafana não configurado.');
        }

        const headers = {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        };
        const orgUrl = `${baseUrl}/api/org`;
        const orgRes = await httpGetWithTlsOption(orgUrl, {
          headers,
          allowInsecureTls,
          timeoutMs: 10000,
        });

        if (orgRes.ok) {
          let orgDetail = '';
          try {
            const parsed = JSON.parse(orgRes.body) as { id?: number; name?: string };
            if (parsed?.name) {
              orgDetail = ` (org: "${parsed.name}"${parsed.id ? ` #${parsed.id}` : ''})`;
            }
          } catch {
            // Mantém mensagem padrão caso o retorno não seja JSON
          }
          ok = true;
          message = `Grafana autenticado em ${baseUrl}${orgDetail}${allowInsecureTls ? ' (SSL autoassinado permitido)' : ''}`;
        } else if (orgRes.status === 403) {
          // Fallback para Service Accounts com RBAC restrito sem orgs:read
          const searchUrl = `${baseUrl}/api/search?limit=1`;
          const searchRes = await httpGetWithTlsOption(searchUrl, {
            headers,
            allowInsecureTls,
            timeoutMs: 10000,
          });
          if (searchRes.ok) {
            ok = true;
            message = `Grafana autenticado em ${baseUrl} (Service Account com permissões restritas)${allowInsecureTls ? ' (SSL autoassinado permitido)' : ''}`;
          } else {
            const snippet = orgRes.body.slice(0, 250);
            ok = false;
            message = `HTTP ${orgRes.status} em ${orgUrl} — Service Account sem permissão ou token inválido.${snippet ? ` (${snippet})` : ''}`;
          }
        } else {
          const snippet = orgRes.body.slice(0, 250);
          ok = false;
          message =
            orgRes.status === 401
              ? `HTTP 401 em ${orgUrl} — Service Account Token inválido, revogado ou expirado.${snippet ? ` (${snippet})` : ''}`
              : `HTTP ${orgRes.status} em ${orgUrl}${snippet ? `: ${snippet}` : ''}`;
        }
      } else if (cred.type === CredentialType.CUSTOM_ENV) {
        const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
          cred.secretEncrypted,
        );
        const envKeys = extractUniqueCustomEnvKeys(String(secrets?.envText ?? ''));
        if (envKeys.length === 0) {
          ok = false;
          message = 'Nenhuma variável válida (CHAVE=VALOR) encontrada nesta credencial.';
        } else {
          ok = true;
          message = `${envKeys.length} variável(is) de ambiente validada(s) para injeção: ${envKeys.join(', ')}.`;
        }
      } else {
        ok = true;
        message = 'Variáveis de ambiente validadas com sucesso.';
      }
    } catch (err) {
      ok = false;
      message = err instanceof Error ? err.message : 'Falha ao testar credencial.';
    } finally {
      if (prepared) {
        await prepared.cleanup().catch(() => undefined);
      }
      await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }

    cred.lastTestedAt = new Date();
    cred.lastTestStatus = ok ? CredentialTestStatus.OK : CredentialTestStatus.ERROR;
    await this.credentialsRepo.save(cred);

    return {
      ok,
      status: cred.lastTestStatus,
      message,
      testedAt: cred.lastTestedAt,
    };
  }

  private runDetachedCommand(
    cmd: string,
    args: string[],
    env: NodeJS.ProcessEnv,
    timeoutMs: number,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, {
        env,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        terminateChildProcess(child).catch(() => undefined);
        reject(new Error(`Timeout após ${Math.round(timeoutMs / 1000)}s executando ${cmd}.`));
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (code === 0) {
          resolve(stdout);
        } else {
          const detail = (stderr || stdout).trim();
          reject(new Error(detail || `${cmd} encerrou com código ${code ?? -1}.`));
        }
      });
    });
  }

  private async testPostgresRuntime(
    cred: Credential,
    env: NodeJS.ProcessEnv,
  ): Promise<{ message: string; detectedVersion: string }> {
    const sql =
      "SELECT current_setting('server_version'), current_database(), current_user, COALESCE(current_schema(), 'public'), current_setting('transaction_read_only');";

    let serverVersion = '';
    let currentDb = '';
    let currentUser = '';
    let currentSchema = '';
    let txReadOnly = '';
    let clientInfo = '';

    try {
      const versionOut = await execFileAsync('psql', ['--version'], {
        env,
        timeout: 5000,
      });
      clientInfo = versionOut.stdout.trim();

      const { stdout } = await execFileAsync(
        'psql',
        [
          `service=${cred.slug}`,
          '-X',
          '-A',
          '-t',
          '-F',
          '|',
          '-v',
          'ON_ERROR_STOP=1',
          '-c',
          sql,
        ],
        { env, timeout: 15000 },
      );

      const firstLine = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find(Boolean);
      const parts = (firstLine || '').split('|');
      serverVersion = (parts[0] || '').trim();
      currentDb = (parts[1] || '').trim();
      currentUser = (parts[2] || '').trim();
      currentSchema = (parts[3] || 'public').trim();
      txReadOnly = (parts[4] || '').trim();
    } catch (err) {
      const isPsqlMissing =
        err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'ENOENT';

      if (!isPsqlMissing) {
        const stderrMsg =
          err && typeof err === 'object' && 'stderr' in err
            ? String((err as { stderr?: string }).stderr || '').trim()
            : '';
        throw new Error(
          stderrMsg || (err instanceof Error ? err.message : 'Falha ao conectar via psql.'),
        );
      }

      // Fallback para ambiente local de desenvolvimento fora do container sem binário psql instalado
      const slugEnv = sanitizeEnvIdentifier(cred.slug);
      const connectionString = env[`TRG_PG_${slugEnv}_URL`];
      if (!connectionString) {
        throw new Error('URL de conexão PostgreSQL não preparada no ambiente.');
      }
      const sslMode = String(env[`TRG_PG_${slugEnv}_SSLMODE`] || 'prefer');
      const client = new PgClient({
        connectionString,
        connectionTimeoutMillis: 12000,
        ...(sslMode === 'require' ? { ssl: { rejectUnauthorized: false } } : {}),
      });
      try {
        await client.connect();
        const res = await client.query<{
          server_version: string;
          current_database: string;
          current_user: string;
          current_schema: string;
          transaction_read_only: string;
        }>(
          "SELECT current_setting('server_version') AS server_version, current_database() AS current_database, current_user AS current_user, COALESCE(current_schema(), 'public') AS current_schema, current_setting('transaction_read_only') AS transaction_read_only",
        );
        const row = res.rows[0];
        serverVersion = row?.server_version || '';
        currentDb = row?.current_database || '';
        currentUser = row?.current_user || '';
        currentSchema = row?.current_schema || 'public';
        txReadOnly = row?.transaction_read_only || '';
        clientInfo = 'driver Node.js pg (binário psql disponível no container Docker)';
      } finally {
        await client.end().catch(() => undefined);
      }
    }

    const modeLabel =
      txReadOnly === 'on'
        ? 'Somente leitura (transaction_read_only=on)'
        : 'Leitura e escrita';
    const useSshTunnel = String(cred.metadata?.useSshTunnel || 'false') === 'true';
    const sshLabel = useSshTunnel
      ? ` · Túnel SSH: ${String(cred.metadata?.sshCredentialSlug || cred.metadata?.sshCredentialName || 'ativo')}`
      : '';

    const lines = [
      `PostgreSQL ${serverVersion || 'conectado'} autenticado com sucesso`,
      `Banco: ${currentDb} (schema: ${currentSchema}) · Usuário: ${currentUser}`,
      `Acesso: ${modeLabel}${sshLabel}`,
      ...(clientInfo ? [`Cliente: ${clientInfo}`] : []),
    ];

    return {
      message: lines.join('\n'),
      detectedVersion: serverVersion,
    };
  }

  private async startSshPortForwardTunnel(params: {
    sshDir: string;
    tunnelIndex: number;
    sshCred: Credential;
    sshSecrets: Record<string, unknown>;
    targetHost: string;
    targetPort: number;
  }): Promise<{ localPort: number; child: ChildProcess }> {
    const { sshDir, tunnelIndex, sshCred, sshSecrets, targetHost, targetPort } = params;
    await mkdir(sshDir, { recursive: true, mode: 0o700 });

    const sshHost = String(sshCred.metadata?.host || '').trim();
    const sshPort = parseInt(String(sshCred.metadata?.port || '22'), 10) || 22;
    const sshUsername = String(sshCred.metadata?.username || 'root').trim();
    const privateKey = String(sshSecrets.privateKey || '').trim();
    const sshPassword = String(sshSecrets.password || '');

    if (!sshHost) {
      throw new Error(`A credencial SSH "${sshCred.name}" não possui Host configurado.`);
    }
    if (!privateKey && !sshPassword) {
      throw new Error(
        `A credencial SSH "${sshCred.name}" não possui chave privada nem senha configurada.`,
      );
    }

    const localPort = await allocateEphemeralPort();
    const ctlSocketPath = path.join(sshDir, `t${tunnelIndex}.ctl`);
    const knownHostsPath = path.join(sshDir, 'known_hosts');

    const sshArgs: string[] = [
      '-N',
      '-M',
      '-S',
      ctlSocketPath,
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ConnectTimeout=10',
      '-o',
      'ServerAliveInterval=15',
      '-o',
      'ServerAliveCountMax=3',
      '-o',
      'StrictHostKeyChecking=accept-new',
      '-o',
      `UserKnownHostsFile=${knownHostsPath}`,
    ];

    const spawnEnv: NodeJS.ProcessEnv = { ...process.env };

    if (privateKey) {
      const keyPath = path.join(sshDir, `t${tunnelIndex}.key`);
      await writeFile(keyPath, privateKey.endsWith('\n') ? privateKey : `${privateKey}\n`, {
        mode: 0o600,
      });
      await chmod(keyPath, 0o600);
      sshArgs.push('-i', keyPath, '-o', 'IdentitiesOnly=yes');
    }

    if (sshPassword) {
      const passPath = path.join(sshDir, `t${tunnelIndex}.pass`);
      const askpassPath = path.join(sshDir, `t${tunnelIndex}.askpass.sh`);
      const escapedPassPath = passPath.replace(/'/g, `'\\''`);
      await writeFile(passPath, sshPassword, { mode: 0o600 });
      await chmod(passPath, 0o600);
      await writeFile(askpassPath, `#!/bin/sh\nexec cat '${escapedPassPath}'\n`, {
        mode: 0o700,
      });
      await chmod(askpassPath, 0o700);
      sshArgs.push('-o', 'BatchMode=no', '-o', 'NumberOfPasswordPrompts=1');
      spawnEnv.SSH_ASKPASS = askpassPath;
      spawnEnv.SSH_ASKPASS_REQUIRE = 'force';
      spawnEnv.DISPLAY = 'triggerops:0';
    } else {
      sshArgs.push('-o', 'BatchMode=yes');
    }

    sshArgs.push(
      '-p',
      String(sshPort),
      '-L',
      `127.0.0.1:${localPort}:${targetHost}:${targetPort}`,
      `${sshUsername}@${sshHost}`,
    );

    const child = spawn('ssh', sshArgs, {
      env: spawnEnv,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 4000) {
        stderr += chunk.toString('utf8');
      }
    });

    const startedAt = Date.now();
    const timeoutMs = 14000;

    await new Promise<void>((resolve, reject) => {
      let finished = false;

      const fail = (err: Error) => {
        if (finished) return;
        finished = true;
        clearInterval(poller);
        terminateChildProcess(child).catch(() => undefined);
        reject(err);
      };

      child.once('error', (err) => {
        fail(
          new Error(
            `Falha ao iniciar processo SSH para túnel "${sshCred.slug}": ${err.message}`,
          ),
        );
      });

      child.once('exit', (code) => {
        const detail = stderr.trim();
        fail(
          new Error(
            `Falha ao estabelecer túnel SSH via "${sshCred.name}" (${sshUsername}@${sshHost}:${sshPort} -> ${targetHost}:${targetPort}): ${
              detail || `processo ssh encerrou com código ${code ?? -1}`
            }`,
          ),
        );
      });

      const poller = setInterval(async () => {
        if (finished) return;
        if (Date.now() - startedAt > timeoutMs) {
          fail(
            new Error(
              `Timeout ao estabelecer túnel SSH via "${sshCred.name}" (${sshUsername}@${sshHost}:${sshPort}).`,
            ),
          );
          return;
        }
        try {
          const st = await stat(ctlSocketPath);
          if (st.isSocket()) {
            finished = true;
            clearInterval(poller);
            resolve();
          }
        } catch {
          // Control socket ainda não criado; aguarda próximo ciclo
        }
      }, 60);
    });

    return { localPort, child };
  }

  /**
   * Injeta credenciais selecionadas de forma efêmera em um diretório isolado de execução.
   */
  async prepareRuntime(
    runDir: string,
    credentials: Credential[],
  ): Promise<PreparedRuntimeCredentials> {
    const env: Record<string, string> = {};
    const secretsToRedact: string[] = [];
    const sshEntries: string[] = [];
    const sshPasswordsMap: {
      byKey: Record<string, string>;
      byUserHost: Record<string, string>;
      byHost: Record<string, string>;
      fallback: string;
    } = {
      byKey: {},
      byUserHost: {},
      byHost: {},
      fallback: '',
    };
    let hasSshPassword = false;
    const sshHostsMeta: Array<{
      slug: string;
      name: string;
      host: string;
      port: number;
      username: string;
      tags: string[];
    }> = [];

    const pgServiceEntries: string[] = [];
    const pgPassLines: string[] = [];
    const pgDatabasesMeta: Array<{
      slug: string;
      name: string;
      service: string;
      host: string;
      port: number;
      targetHost: string;
      targetPort: number;
      database: string;
      username: string;
      sslMode: string;
      defaultSchema: string;
      readOnly: boolean;
      viaSshTunnel: boolean;
      sshCredentialSlug: string | null;
      tags: string[];
    }> = [];

    const tunnelProcesses: ChildProcess[] = [];
    let tunnelCounter = 0;

    const cleanup = async () => {
      await Promise.all(
        tunnelProcesses.map((proc) => terminateChildProcess(proc).catch(() => undefined)),
      );
    };

    const sshDir = path.join(runDir, 'ssh');
    const pgDir = path.join(runDir, 'pg');

    try {
      for (const cred of credentials) {
        const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
          cred.secretEncrypted,
        );

        for (const val of Object.values(secrets)) {
          if (typeof val === 'string' && val.trim().length >= 4) {
            secretsToRedact.push(val.trim());
          }
        }

        if (cred.type === CredentialType.SSH) {
          await mkdir(sshDir, { recursive: true, mode: 0o700 });
          const host = String(cred.metadata?.host || '').trim();
          const port = parseInt(String(cred.metadata?.port || '22'), 10) || 22;
          const username = String(cred.metadata?.username || 'root').trim();
          const privateKey = String(secrets.privateKey || '').trim();
          const password = String(secrets.password || '');

          let keyLine = '';
          let keyPath = '';
          if (privateKey) {
            keyPath = path.join(sshDir, `${cred.slug}.key`);
            await writeFile(keyPath, privateKey.endsWith('\n') ? privateKey : `${privateKey}\n`, {
              mode: 0o600,
            });
            await chmod(keyPath, 0o600);
            keyLine = `  IdentityFile ${keyPath}\n  IdentitiesOnly yes\n`;
          }

          let passwordLine = '';
          if (password) {
            hasSshPassword = true;
            passwordLine = `  NumberOfPasswordPrompts 1\n`;
            if (keyPath) sshPasswordsMap.byKey[keyPath] = password;
            if (host) {
              sshPasswordsMap.byUserHost[`${username}@${host}`] = password;
              sshPasswordsMap.byHost[host] = password;
            }
            if (!sshPasswordsMap.fallback) {
              sshPasswordsMap.fallback = password;
            }
          }

          sshEntries.push(
            `Host ${cred.slug}\n` +
              `  HostName ${host}\n` +
              `  Port ${port}\n` +
              `  User ${username}\n` +
              keyLine +
              passwordLine +
              `  StrictHostKeyChecking accept-new\n` +
              `  UserKnownHostsFile ${path.join(sshDir, 'known_hosts')}\n`,
          );

          sshHostsMeta.push({
            slug: cred.slug,
            name: cred.name,
            host,
            port,
            username,
            tags: cred.tags,
          });
        } else if (cred.type === CredentialType.POSTGRESQL) {
          await mkdir(pgDir, { recursive: true, mode: 0o700 });
          const pgCfg = resolvePostgresConnectionConfig(cred.metadata, secrets);

          if (pgCfg.password && pgCfg.password.length >= 4) {
            secretsToRedact.push(pgCfg.password);
            const encodedPwd = encodeURIComponent(pgCfg.password);
            if (encodedPwd.length >= 4) {
              secretsToRedact.push(encodedPwd);
            }
          }

          let effectiveHost = pgCfg.host;
          let effectivePort = pgCfg.port;
          let sshCredentialSlug: string | null = null;

          if (pgCfg.useSshTunnel) {
            if (!pgCfg.sshCredentialId) {
              throw new Error(
                `A credencial PostgreSQL "${cred.name}" está com túnel SSH ativo, mas nenhuma credencial SSH foi vinculada.`,
              );
            }
            const linkedSsh =
              credentials.find(
                (c) => c.id === pgCfg.sshCredentialId && c.type === CredentialType.SSH,
              ) ||
              (await this.credentialsRepo.findOne({
                where: { id: pgCfg.sshCredentialId },
              }));

            if (!linkedSsh || linkedSsh.type !== CredentialType.SSH) {
              throw new Error(
                `A credencial SSH vinculada ao banco "${cred.name}" não foi encontrada ou foi removida.`,
              );
            }

            const sshSecrets = this.cryptoService.decryptJson<Record<string, unknown>>(
              linkedSsh.secretEncrypted,
            );
            for (const val of Object.values(sshSecrets)) {
              if (typeof val === 'string' && val.trim().length >= 4) {
                secretsToRedact.push(val.trim());
              }
            }

            const tunnel = await this.startSshPortForwardTunnel({
              sshDir,
              tunnelIndex: tunnelCounter++,
              sshCred: linkedSsh,
              sshSecrets,
              targetHost: pgCfg.host,
              targetPort: pgCfg.port,
            });
            tunnelProcesses.push(tunnel.child);
            effectiveHost = '127.0.0.1';
            effectivePort = tunnel.localPort;
            sshCredentialSlug = linkedSsh.slug;
          }

          const optionFlags: string[] = [];
          if (pgCfg.readOnly) {
            optionFlags.push('-c default_transaction_read_only=on');
          }
          if (
            pgCfg.defaultSchema &&
            pgCfg.defaultSchema !== 'public' &&
            /^[a-zA-Z_][a-zA-Z0-9_$]*$/.test(pgCfg.defaultSchema)
          ) {
            optionFlags.push(`-c search_path=${pgCfg.defaultSchema},public`);
          }
          if (pgCfg.extraParams.options) {
            optionFlags.push(pgCfg.extraParams.options);
          }
          const combinedOptions = optionFlags.join(' ').trim();

          const useHostAddrForTlsVerify =
            pgCfg.useSshTunnel && pgCfg.sslMode === 'verify-full' && pgCfg.host !== '127.0.0.1';

          const serviceLines = [
            `[${cred.slug}]`,
            `host=${useHostAddrForTlsVerify ? pgCfg.host : effectiveHost}`,
            ...(useHostAddrForTlsVerify ? [`hostaddr=${effectiveHost}`] : []),
            `port=${effectivePort}`,
            `dbname=${pgCfg.database}`,
            `user=${pgCfg.username}`,
            `sslmode=${pgCfg.sslMode}`,
            `connect_timeout=10`,
            `application_name=trigger-ops`,
          ];
          if (combinedOptions) {
            serviceLines.push(`options=${combinedOptions}`);
          }
          for (const [extraKey, extraVal] of Object.entries(pgCfg.extraParams)) {
            if (
              extraKey !== 'options' &&
              /^[a-z_][a-z0-9_]*$/i.test(extraKey) &&
              !extraVal.includes('\n')
            ) {
              serviceLines.push(`${extraKey}=${extraVal}`);
            }
          }
          pgServiceEntries.push(serviceLines.join('\n'));

          if (pgCfg.password) {
            const passHosts = useHostAddrForTlsVerify
              ? [pgCfg.host, effectiveHost]
              : [effectiveHost];
            for (const h of passHosts) {
              pgPassLines.push(
                [
                  escapePgPassField(h),
                  escapePgPassField(String(effectivePort)),
                  escapePgPassField(pgCfg.database),
                  escapePgPassField(pgCfg.username),
                  escapePgPassField(pgCfg.password),
                ].join(':'),
              );
              pgPassLines.push(
                [
                  escapePgPassField(h),
                  escapePgPassField(String(effectivePort)),
                  '*',
                  escapePgPassField(pgCfg.username),
                  escapePgPassField(pgCfg.password),
                ].join(':'),
              );
            }
          }

          const slugEnv = sanitizeEnvIdentifier(cred.slug);
          const urlAuth = pgCfg.password
            ? `${encodeURIComponent(pgCfg.username)}:${encodeURIComponent(pgCfg.password)}`
            : encodeURIComponent(pgCfg.username);
          const urlParams = new URLSearchParams();
          urlParams.set(
            'sslmode',
            useHostAddrForTlsVerify ? 'require' : pgCfg.sslMode,
          );
          if (combinedOptions) {
            urlParams.set('options', combinedOptions);
          }
          for (const [extraKey, extraVal] of Object.entries(pgCfg.extraParams)) {
            if (extraKey !== 'options') {
              urlParams.set(extraKey, extraVal);
            }
          }
          const effectiveUrl = `postgresql://${urlAuth}@${effectiveHost}:${effectivePort}/${encodeURIComponent(
            pgCfg.database,
          )}?${urlParams.toString()}`;

          if (pgCfg.password) {
            secretsToRedact.push(effectiveUrl);
          }

          env[`TRG_PG_${slugEnv}_SERVICE`] = cred.slug;
          env[`TRG_PG_${slugEnv}_URL`] = effectiveUrl;
          env[`TRG_PG_${slugEnv}_HOST`] = effectiveHost;
          env[`TRG_PG_${slugEnv}_PORT`] = String(effectivePort);
          env[`TRG_PG_${slugEnv}_DATABASE`] = pgCfg.database;
          env[`TRG_PG_${slugEnv}_USER`] = pgCfg.username;
          env[`TRG_PG_${slugEnv}_SSLMODE`] = pgCfg.sslMode;
          env[`TRG_PG_${slugEnv}_READ_ONLY`] = pgCfg.readOnly ? 'true' : 'false';

          pgDatabasesMeta.push({
            slug: cred.slug,
            name: cred.name,
            service: cred.slug,
            host: effectiveHost,
            port: effectivePort,
            targetHost: pgCfg.host,
            targetPort: pgCfg.port,
            database: pgCfg.database,
            username: pgCfg.username,
            sslMode: pgCfg.sslMode,
            defaultSchema: pgCfg.defaultSchema,
            readOnly: pgCfg.readOnly,
            viaSshTunnel: pgCfg.useSshTunnel,
            sshCredentialSlug,
            tags: cred.tags,
          });
        } else if (cred.type === CredentialType.AWS_CLI) {
          if (secrets.accessKeyId) env.AWS_ACCESS_KEY_ID = String(secrets.accessKeyId);
          if (secrets.secretAccessKey) env.AWS_SECRET_ACCESS_KEY = String(secrets.secretAccessKey);
          if (cred.metadata?.region) env.AWS_DEFAULT_REGION = String(cred.metadata.region);
        } else if (cred.type === CredentialType.SUPABASE_CLI) {
          if (secrets.accessToken) env.SUPABASE_ACCESS_TOKEN = String(secrets.accessToken);
          if (cred.metadata?.projectRef)
            env.SUPABASE_PROJECT_REF = String(cred.metadata.projectRef);
        } else if (cred.type === CredentialType.GITHUB_CLI) {
          if (secrets.token) env.GH_TOKEN = String(secrets.token);
          if (cred.metadata?.orgOrOwner) env.GH_OWNER = String(cred.metadata.orgOrOwner);
        } else if (cred.type === CredentialType.UPTIME_KUMA) {
          if (cred.metadata?.baseUrl) {
            env.UPTIME_KUMA_URL = String(cred.metadata.baseUrl).trim().replace(/\/$/, '');
          }
          if (secrets.apiKey) env.UPTIME_KUMA_API_KEY = String(secrets.apiKey).trim();
          if (String(cred.metadata?.allowInsecureTls || '') === 'true') {
            env.UPTIME_KUMA_INSECURE_TLS = 'true';
          }
        } else if (cred.type === CredentialType.PORTAINER) {
          if (cred.metadata?.baseUrl) {
            env.PORTAINER_URL = String(cred.metadata.baseUrl).trim().replace(/\/$/, '');
          }
          if (secrets.apiToken) env.PORTAINER_API_TOKEN = String(secrets.apiToken).trim();
          if (String(cred.metadata?.allowInsecureTls || '') === 'true') {
            env.PORTAINER_INSECURE_TLS = 'true';
          }
        } else if (cred.type === CredentialType.N8N) {
          const baseUrl = normalizeN8nBaseUrl(String(cred.metadata?.baseUrl || ''));
          if (baseUrl) {
            env.N8N_URL = baseUrl;
          }
          if (secrets.apiKey) env.N8N_API_KEY = String(secrets.apiKey).trim();
          if (String(cred.metadata?.allowInsecureTls || '') === 'true') {
            env.N8N_INSECURE_TLS = 'true';
          }
        } else if (cred.type === CredentialType.DATADOG) {
          const site = normalizeDatadogSite(String(cred.metadata?.site || ''));
          const authMode =
            String(cred.metadata?.authMode || 'pat') === 'legacy_keys' ? 'legacy_keys' : 'pat';
          if (site) {
            env.DD_SITE = site;
            env.DD_API_URL = `https://api.${site}`;
          }
          env.DD_AUTH_MODE = authMode;
          if (authMode === 'legacy_keys') {
            if (secrets.apiKey) env.DD_API_KEY = String(secrets.apiKey).trim();
            if (secrets.appKey) env.DD_APP_KEY = String(secrets.appKey).trim();
          } else {
            if (secrets.accessToken) env.DD_ACCESS_TOKEN = String(secrets.accessToken).trim();
          }
        } else if (cred.type === CredentialType.GRAFANA) {
          const baseUrl = normalizeGrafanaBaseUrl(String(cred.metadata?.baseUrl || ''));
          if (baseUrl) {
            env.GRAFANA_URL = baseUrl;
          }
          if (secrets.serviceAccountToken) {
            env.GRAFANA_TOKEN = String(secrets.serviceAccountToken).trim();
          }
          if (String(cred.metadata?.allowInsecureTls || '') === 'true') {
            env.GRAFANA_INSECURE_TLS = 'true';
          }
        } else if (cred.type === CredentialType.CUSTOM_ENV) {
          const parsedVars = parseCustomEnvText(String(secrets.envText || ''));
          for (const { key, value: val } of parsedVars) {
            env[key] = val;
            if (val.length >= 4) secretsToRedact.push(val);
          }
        }
      }

      if (sshEntries.length > 0) {
        const sshConfigPath = path.join(sshDir, 'config');
        const sshHostsJsonPath = path.join(sshDir, 'hosts.json');
        await writeFile(sshConfigPath, sshEntries.join('\n'), { mode: 0o600 });
        await writeFile(sshHostsJsonPath, JSON.stringify(sshHostsMeta, null, 2), { mode: 0o600 });
        env.TRG_SSH_CONFIG = sshConfigPath;
        env.TRG_SSH_HOSTS_JSON = sshHostsJsonPath;

        if (hasSshPassword) {
          const passwordsJsonPath = path.join(sshDir, 'passwords.json');
          const askpassScriptPath = path.join(sshDir, 'askpass.py');
          await writeFile(passwordsJsonPath, JSON.stringify(sshPasswordsMap), { mode: 0o600 });
          await chmod(passwordsJsonPath, 0o600);
          const askpassCode = [
            '#!/usr/bin/env python3',
            'import json, sys',
            `with open(${JSON.stringify(passwordsJsonPath)}, 'r', encoding='utf-8') as f:`,
            '    data = json.load(f)',
            'prompt = sys.argv[1] if len(sys.argv) > 1 else ""',
            'for k, v in data.get("byKey", {}).items():',
            '    if k in prompt:',
            '        sys.stdout.write(v); sys.exit(0)',
            'for k, v in data.get("byUserHost", {}).items():',
            '    if k in prompt:',
            '        sys.stdout.write(v); sys.exit(0)',
            'for k, v in data.get("byHost", {}).items():',
            '    if k in prompt:',
            '        sys.stdout.write(v); sys.exit(0)',
            'sys.stdout.write(data.get("fallback", ""))',
            '',
          ].join('\n');
          await writeFile(askpassScriptPath, askpassCode, { mode: 0o700 });
          await chmod(askpassScriptPath, 0o700);
          env.SSH_ASKPASS = askpassScriptPath;
          env.SSH_ASKPASS_REQUIRE = 'force';
          env.DISPLAY = 'triggerops:0';
        }
      }

      if (pgServiceEntries.length > 0) {
        const pgServicePath = path.join(pgDir, 'pg_service.conf');
        const pgPassPath = path.join(pgDir, '.pgpass');
        const pgDatabasesJsonPath = path.join(pgDir, 'databases.json');

        await writeFile(pgServicePath, `${pgServiceEntries.join('\n\n')}\n`, { mode: 0o600 });
        await chmod(pgServicePath, 0o600);
        await writeFile(pgPassPath, `${pgPassLines.join('\n')}\n`, { mode: 0o600 });
        await chmod(pgPassPath, 0o600);
        await writeFile(pgDatabasesJsonPath, JSON.stringify(pgDatabasesMeta, null, 2), {
          mode: 0o600,
        });
        await chmod(pgDatabasesJsonPath, 0o600);

        env.PGSERVICEFILE = pgServicePath;
        env.PGPASSFILE = pgPassPath;
        env.TRG_PG_SERVICE_FILE = pgServicePath;
        env.TRG_PG_DATABASES_JSON = pgDatabasesJsonPath;

        if (pgDatabasesMeta.length === 1) {
          env.PGSERVICE = pgDatabasesMeta[0].service;
        }
      }
    } catch (err) {
      await cleanup();
      throw err;
    }

    return { env, secretsToRedact, cleanup };
  }
}
