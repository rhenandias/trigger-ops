import { Injectable } from '@nestjs/common';
import { createSign } from 'crypto';
import { GitProviderType, RepositoryPermission } from '../../database/entities';
import {
  GitInstallationInfo,
  GitProviderDriver,
  GitProviderTestResult,
  RemoteRepositoryInfo,
  ScopedAccessToken,
  ScopedTokenOptions,
} from './git-provider-driver.interface';

const GITHUB_API_BASE = 'https://api.github.com';

const READ_ONLY_CAPABLE_SCOPES = new Set([
  'metadata',
  'contents',
  'pull_requests',
  'actions',
  'issues',
  'checks',
  'statuses',
  'workflows',
  'deployments',
  'environments',
]);

@Injectable()
export class GitHubAppDriver implements GitProviderDriver {
  readonly type = GitProviderType.GITHUB_APP;
  readonly label = 'GitHub App';
  readonly description =
    'Aplicativo interno instalado na organização GitHub com tokens efêmeros de instalação (sem uso de PAT pessoal).';
  readonly gitHost = 'github.com';

  private base64UrlEncode(input: Buffer | string): string {
    const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
    return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  }

  private normalizePrivateKey(rawKey: string): string {
    const trimmed = String(rawKey || '').trim();
    if (!trimmed) {
      throw new Error('A chave privada (.pem) do GitHub App é obrigatória.');
    }
    return trimmed.replace(/\\n/g, '\n');
  }

  private createAppJwt(appId: string, privateKeyPem: string): string {
    const cleanAppId = String(appId || '').trim();
    if (!cleanAppId) {
      throw new Error('O App ID do GitHub App é obrigatório.');
    }
    const pem = this.normalizePrivateKey(privateKeyPem);
    const now = Math.floor(Date.now() / 1000);
    const header = this.base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = this.base64UrlEncode(
      JSON.stringify({
        iat: now - 60,
        exp: now + 540,
        iss: cleanAppId,
      }),
    );
    const signingInput = `${header}.${payload}`;
    const signer = createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = signer.sign(pem);
    return `${signingInput}.${this.base64UrlEncode(signature)}`;
  }

  private async githubRequest<T>(
    endpoint: string,
    options: {
      method?: string;
      token: string;
      body?: Record<string, unknown>;
    },
  ): Promise<T> {
    const res = await fetch(`${GITHUB_API_BASE}${endpoint}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${options.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'trigger-ops',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }

    if (!res.ok) {
      const msg =
        parsed && typeof parsed === 'object' && 'message' in parsed
          ? String((parsed as { message: unknown }).message)
          : `HTTP ${res.status}`;
      throw new Error(`GitHub API (${res.status}): ${msg}`);
    }

    return parsed as T;
  }

  async discoverInstallations(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
  ): Promise<GitInstallationInfo[]> {
    const appId = String(config.appId || '').trim();
    const privateKey = String(secrets.privateKey || '').trim();
    const jwt = this.createAppJwt(appId, privateKey);

    const appInfo = await this.githubRequest<{ name?: string; slug?: string; html_url?: string }>(
      '/app',
      { token: jwt },
    );

    const installations = await this.githubRequest<
      Array<{
        id: number;
        account?: { login?: string; type?: string; avatar_url?: string };
        repository_selection?: string;
        permissions?: Record<string, string>;
        html_url?: string;
      }>
    >('/app/installations?per_page=100', { token: jwt });

    return installations.map((inst) => ({
      installationId: String(inst.id),
      accountLogin: inst.account?.login || 'desconhecido',
      accountType: inst.account?.type || 'Organization',
      accountAvatarUrl: inst.account?.avatar_url ?? null,
      repositorySelection: inst.repository_selection,
      permissions: inst.permissions ?? {},
      appName: appInfo.name,
      appSlug: appInfo.slug,
      htmlUrl: inst.html_url || appInfo.html_url,
    }));
  }

  async testConnection(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
  ): Promise<GitProviderTestResult> {
    const appId = String(config.appId || '').trim();
    const installationId = String(config.installationId || '').trim();
    const privateKey = String(secrets.privateKey || '').trim();

    if (!installationId) {
      throw new Error('O Installation ID do GitHub App é obrigatório.');
    }

    const jwt = this.createAppJwt(appId, privateKey);
    const installation = await this.githubRequest<{
      id: number;
      account?: { login?: string; type?: string };
      permissions?: Record<string, string>;
    }>(`/app/installations/${encodeURIComponent(installationId)}`, { token: jwt });

    // Valida geração efetiva de token de instalação
    await this.generateAccessToken(
      { ...config, permissions: installation.permissions ?? config.permissions },
      secrets,
      { permission: RepositoryPermission.READ_ONLY },
    );

    return {
      ok: true,
      message: `Conexão validada com sucesso (${installation.account?.login || installationId}).`,
      accountLogin: installation.account?.login,
      accountType: installation.account?.type,
      permissions: installation.permissions ?? {},
    };
  }

  async listRemoteRepositories(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
  ): Promise<RemoteRepositoryInfo[]> {
    const access = await this.generateAccessToken(config, secrets, {
      permission: RepositoryPermission.READ_ONLY,
    });

    const results: RemoteRepositoryInfo[] = [];
    let page = 1;
    const perPage = 100;

    while (page <= 20) {
      const data = await this.githubRequest<{
        total_count: number;
        repositories: Array<{
          id: number;
          full_name: string;
          name: string;
          owner?: { login?: string };
          default_branch?: string;
          private?: boolean;
          language?: string | null;
          description?: string | null;
          clone_url: string;
          html_url?: string;
          updated_at?: string;
        }>;
      }>(`/installation/repositories?per_page=${perPage}&page=${page}`, {
        token: access.token,
      });

      const batch = data.repositories ?? [];
      for (const repo of batch) {
        results.push({
          externalId: String(repo.id),
          fullName: repo.full_name,
          owner: repo.owner?.login || repo.full_name.split('/')[0] || '',
          name: repo.name,
          defaultBranch: repo.default_branch || 'main',
          isPrivate: Boolean(repo.private),
          language: repo.language ?? null,
          description: repo.description ?? '',
          cloneUrl: repo.clone_url,
          webUrl: repo.html_url ?? null,
          updatedAt: repo.updated_at ?? null,
        });
      }

      if (batch.length < perPage || results.length >= (data.total_count ?? 0)) {
        break;
      }
      page += 1;
    }

    return results.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async generateAccessToken(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
    options: ScopedTokenOptions,
  ): Promise<ScopedAccessToken> {
    const appId = String(config.appId || '').trim();
    const installationId = String(config.installationId || '').trim();
    const privateKey = String(secrets.privateKey || '').trim();

    if (!installationId) {
      throw new Error('O Installation ID do GitHub App não está configurado.');
    }

    const jwt = this.createAppJwt(appId, privateKey);
    const body: Record<string, unknown> = {};

    if (options.repoNames && options.repoNames.length > 0) {
      body.repositories = Array.from(new Set(options.repoNames));
    }

    if (options.permission === RepositoryPermission.READ_ONLY) {
      const granted = (config.permissions ?? {}) as Record<string, string>;
      const downscoped: Record<string, string> = {};
      for (const [scope, level] of Object.entries(granted)) {
        if (READ_ONLY_CAPABLE_SCOPES.has(scope) && (level === 'read' || level === 'write')) {
          downscoped[scope] = 'read';
        }
      }
      if (Object.keys(downscoped).length > 0) {
        body.permissions = downscoped;
      } else {
        body.permissions = { contents: 'read', metadata: 'read' };
      }
    }

    const tokenRes = await this.githubRequest<{
      token: string;
      expires_at: string;
    }>(`/app/installations/${encodeURIComponent(installationId)}/access_tokens`, {
      method: 'POST',
      token: jwt,
      body: Object.keys(body).length > 0 ? body : undefined,
    });

    return {
      username: 'x-access-token',
      token: tokenRes.token,
      expiresAt: tokenRes.expires_at,
      host: this.gitHost,
    };
  }
}
