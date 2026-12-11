import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { execFile } from 'child_process';
import { chmod, mkdir, rm, writeFile } from 'fs/promises';
import * as http from 'http';
import * as https from 'https';
import * as path from 'path';
import { Repository } from 'typeorm';
import { promisify } from 'util';
import { CryptoService } from '../crypto/crypto.service';
import {
  Credential,
  CredentialTestStatus,
  CredentialType,
} from '../database/entities';
import {
  CREDENTIAL_TYPE_SCHEMAS,
  normalizeDatadogSite,
  normalizeGrafanaBaseUrl,
  normalizeN8nBaseUrl,
} from './credential-schemas';
import { CreateCredentialDto, UpdateCredentialDto } from './dto/credential.dto';

const execFileAsync = promisify(execFile);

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

  private sanitize(cred: Credential) {
    return {
      id: cred.id,
      slug: cred.slug,
      name: cred.name,
      type: cred.type,
      tags: cred.tags,
      metadata: cred.metadata,
      lastTestedAt: cred.lastTestedAt,
      lastTestStatus: cred.lastTestStatus,
      createdAt: cred.createdAt,
      updatedAt: cred.updatedAt,
    };
  }

  async list(type?: CredentialType) {
    const where = type ? { type } : {};
    const items = await this.credentialsRepo.find({
      where,
      order: { createdAt: 'DESC' },
    });
    return items.map((c) => this.sanitize(c));
  }

  async findOne(id: string) {
    const cred = await this.credentialsRepo.findOne({ where: { id } });
    if (!cred) {
      throw new NotFoundException('Credencial não encontrada.');
    }
    return this.sanitize(cred);
  }

  async create(dto: CreateCredentialDto) {
    const slug = dto.slug.trim().toLowerCase();
    const existing = await this.credentialsRepo.findOne({ where: { slug } });
    if (existing) {
      throw new ConflictException(`Já existe uma credencial com o slug "${slug}".`);
    }

    const secretEncrypted = this.cryptoService.encryptJson(dto.secrets ?? {});
    const entity = this.credentialsRepo.create({
      slug,
      name: dto.name.trim(),
      type: dto.type,
      tags: (dto.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
      metadata: dto.metadata ?? {},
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
    if (dto.metadata !== undefined) {
      cred.metadata = { ...cred.metadata, ...dto.metadata };
    }
    if (dto.secrets !== undefined) {
      const currentSecrets = this.cryptoService.decryptJson<Record<string, unknown>>(
        cred.secretEncrypted,
      );
      const mergedSecrets = { ...currentSecrets };
      for (const [k, v] of Object.entries(dto.secrets)) {
        if (v !== undefined && v !== '') {
          mergedSecrets[k] = v;
        }
      }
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

    try {
      const prepared = await this.prepareRuntime(tmpDir, [cred]);
      const env = { ...process.env, ...prepared.env };

      if (cred.type === CredentialType.SSH) {
        const sshConfigPath = prepared.env.TRG_SSH_CONFIG;
        const { stdout } = await execFileAsync(
          'ssh',
          [
            '-F',
            sshConfigPath,
            '-o',
            'BatchMode=yes',
            '-o',
            'ConnectTimeout=8',
            cred.slug,
            'echo OK && hostname',
          ],
          { env, timeout: 12000 },
        );
        ok = stdout.includes('OK');
        message = `Conectado via SSH (${stdout.trim().replace(/\n/g, ' — ')})`;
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
      } else {
        ok = true;
        message = 'Variáveis de ambiente validadas com sucesso.';
      }
    } catch (err) {
      ok = false;
      message = err instanceof Error ? err.message : 'Falha ao testar credencial.';
    } finally {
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
    const sshHostsMeta: Array<{
      slug: string;
      name: string;
      host: string;
      port: number;
      username: string;
      tags: string[];
    }> = [];

    const sshDir = path.join(runDir, 'ssh');

    for (const cred of credentials) {
      const secrets = this.cryptoService.decryptJson<Record<string, unknown>>(
        cred.secretEncrypted,
      );

      for (const val of Object.values(secrets)) {
        if (typeof val === 'string' && val.trim().length >= 6) {
          secretsToRedact.push(val.trim());
        }
      }

      if (cred.type === CredentialType.SSH) {
        await mkdir(sshDir, { recursive: true, mode: 0o700 });
        const host = String(cred.metadata?.host || '').trim();
        const port = parseInt(String(cred.metadata?.port || '22'), 10) || 22;
        const username = String(cred.metadata?.username || 'root').trim();
        const privateKey = String(secrets.privateKey || '').trim();

        let keyLine = '';
        if (privateKey) {
          const keyPath = path.join(sshDir, `${cred.slug}.key`);
          await writeFile(keyPath, privateKey.endsWith('\n') ? privateKey : `${privateKey}\n`, {
            mode: 0o600,
          });
          await chmod(keyPath, 0o600);
          keyLine = `  IdentityFile ${keyPath}\n  IdentitiesOnly yes\n`;
        }

        sshEntries.push(
          `Host ${cred.slug}\n` +
            `  HostName ${host}\n` +
            `  Port ${port}\n` +
            `  User ${username}\n` +
            keyLine +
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
      } else if (cred.type === CredentialType.AWS_CLI) {
        if (secrets.accessKeyId) env.AWS_ACCESS_KEY_ID = String(secrets.accessKeyId);
        if (secrets.secretAccessKey) env.AWS_SECRET_ACCESS_KEY = String(secrets.secretAccessKey);
        if (cred.metadata?.region) env.AWS_DEFAULT_REGION = String(cred.metadata.region);
      } else if (cred.type === CredentialType.SUPABASE_CLI) {
        if (secrets.accessToken) env.SUPABASE_ACCESS_TOKEN = String(secrets.accessToken);
        if (cred.metadata?.projectRef) env.SUPABASE_PROJECT_REF = String(cred.metadata.projectRef);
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
        const lines = String(secrets.envText || '').split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith('#') || !line.includes('=')) continue;
          const idx = line.indexOf('=');
          const key = line.slice(0, idx).trim();
          const val = line.slice(idx + 1).trim();
          if (key) {
            env[key] = val;
            if (val.length >= 6) secretsToRedact.push(val);
          }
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
    }

    return { env, secretsToRedact };
  }
}
