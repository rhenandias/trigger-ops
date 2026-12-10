import { GitProviderType, RepositoryPermission } from '../../database/entities';

export interface GitInstallationInfo {
  installationId: string;
  accountLogin: string;
  accountType: string;
  accountAvatarUrl?: string | null;
  repositorySelection?: string;
  permissions?: Record<string, string>;
  appName?: string;
  appSlug?: string;
  htmlUrl?: string;
}

export interface GitProviderTestResult {
  ok: boolean;
  message: string;
  accountLogin?: string;
  accountType?: string;
  permissions?: Record<string, string>;
}

export interface RemoteRepositoryInfo {
  externalId: string;
  fullName: string;
  owner: string;
  name: string;
  defaultBranch: string;
  isPrivate: boolean;
  language: string | null;
  description: string;
  cloneUrl: string;
  webUrl: string | null;
  updatedAt: string | null;
}

export interface ScopedTokenOptions {
  /** Nomes dos repositórios (sem owner) ou fullNames, conforme provedor */
  repoNames?: string[];
  permission: RepositoryPermission;
}

export interface ScopedAccessToken {
  username: string;
  token: string;
  expiresAt: string;
  host: string;
}

export interface GitProviderTypeMeta {
  type: GitProviderType;
  label: string;
  description: string;
  gitHost: string;
}

export interface GitProviderDriver {
  readonly type: GitProviderType;
  readonly label: string;
  readonly description: string;
  readonly gitHost: string;

  discoverInstallations(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
  ): Promise<GitInstallationInfo[]>;

  testConnection(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
  ): Promise<GitProviderTestResult>;

  listRemoteRepositories(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
  ): Promise<RemoteRepositoryInfo[]>;

  generateAccessToken(
    config: Record<string, unknown>,
    secrets: Record<string, unknown>,
    options: ScopedTokenOptions,
  ): Promise<ScopedAccessToken>;
}
