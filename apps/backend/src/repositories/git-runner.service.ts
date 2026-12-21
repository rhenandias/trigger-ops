import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import { access, mkdir, rm, writeFile } from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface GitAuthOptions {
  username: string;
  token: string;
}

export interface RepoLocalMetadata {
  commitSha: string | null;
  commitMessage: string | null;
  diskSizeBytes: string;
}

@Injectable()
export class GitRunnerService {
  private readonly logger = new Logger(GitRunnerService.name);
  readonly baseDir: string;

  constructor(private readonly configService: ConfigService) {
    this.baseDir = path.resolve(this.configService.get<string>('REPOS_BASE_DIR', '/data/repos'));
  }

  buildSafeLocalPath(owner: string, name: string): string {
    const cleanOwner = owner.replace(/[^a-zA-Z0-9._-]/g, '_');
    const cleanName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!cleanOwner || !cleanName || cleanOwner === '..' || cleanName === '..') {
      throw new Error(`Nome de repositório inválido: ${owner}/${name}`);
    }
    const target = path.resolve(this.baseDir, cleanOwner, cleanName);
    if (!target.startsWith(`${this.baseDir}${path.sep}`)) {
      throw new Error(`Caminho de repositório fora do diretório base permitido: ${target}`);
    }
    return target;
  }

  resolveSafeLocalPath(localPath: string): string {
    return this.assertSafePath(localPath);
  }

  private assertSafePath(localPath: string): string {
    const resolved = path.resolve(localPath);
    if (!resolved.startsWith(`${this.baseDir}${path.sep}`)) {
      throw new Error(`Operação bloqueada fora de ${this.baseDir}: ${resolved}`);
    }
    return resolved;
  }

  private sanitizeError(err: unknown, secrets: string[]): string {
    let msg = err instanceof Error ? err.message : String(err);
    if (err && typeof err === 'object' && 'stderr' in err && (err as { stderr?: string }).stderr) {
      msg = String((err as { stderr: string }).stderr).trim() || msg;
    }
    for (const secret of secrets) {
      if (secret) {
        msg = msg.split(secret).join('[REDACTED]');
      }
    }
    return msg;
  }

  private async withAskPass<T>(
    auth: GitAuthOptions,
    fn: (env: NodeJS.ProcessEnv) => Promise<T>,
  ): Promise<T> {
    const askPassPath = path.join('/tmp', `trg-askpass-${randomUUID()}.sh`);
    const script = [
      '#!/bin/sh',
      'case "$1" in',
      '  *Username*|*username*) printf "%s\\n" "$TRG_GIT_USERNAME" ;;',
      '  *) printf "%s\\n" "$TRG_GIT_TOKEN" ;;',
      'esac',
      '',
    ].join('\n');

    await writeFile(askPassPath, script, { mode: 0o700 });
    try {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        GIT_ASKPASS: askPassPath,
        GIT_TERMINAL_PROMPT: '0',
        TRG_GIT_USERNAME: auth.username,
        TRG_GIT_TOKEN: auth.token,
      };
      return await fn(env);
    } finally {
      await rm(askPassPath, { force: true }).catch(() => undefined);
    }
  }

  async cloneRepository(params: {
    cloneUrl: string;
    localPath: string;
    defaultBranch: string;
    auth: GitAuthOptions;
  }): Promise<RepoLocalMetadata> {
    const safePath = this.assertSafePath(params.localPath);
    await mkdir(path.dirname(safePath), { recursive: true });

    // Se existir resquício anterior incompleto, limpa antes de clonar
    await rm(safePath, { recursive: true, force: true }).catch(() => undefined);

    try {
      await this.withAskPass(params.auth, async (env) => {
        await execFileAsync(
          'git',
          ['clone', '--branch', params.defaultBranch, params.cloneUrl, safePath],
          {
            env,
            maxBuffer: 20 * 1024 * 1024,
            timeout: 15 * 60 * 1000,
          },
        );
      });
    } catch (err) {
      await rm(safePath, { recursive: true, force: true }).catch(() => undefined);
      throw new Error(this.sanitizeError(err, [params.auth.token]));
    }

    return this.getRepoMetadata(safePath);
  }

  async syncRepository(params: {
    cloneUrl: string;
    localPath: string;
    defaultBranch: string;
    auth: GitAuthOptions;
  }): Promise<RepoLocalMetadata> {
    const safePath = this.assertSafePath(params.localPath);

    let exists = false;
    try {
      await access(path.join(safePath, '.git'));
      exists = true;
    } catch {
      exists = false;
    }

    if (!exists) {
      return this.cloneRepository(params);
    }

    try {
      await this.withAskPass(params.auth, async (env) => {
        await execFileAsync('git', ['-C', safePath, 'remote', 'set-url', 'origin', params.cloneUrl], {
          env,
          timeout: 30_000,
        });
        await execFileAsync('git', ['-C', safePath, 'fetch', '--all', '--prune', '--tags'], {
          env,
          maxBuffer: 20 * 1024 * 1024,
          timeout: 10 * 60 * 1000,
        });
        await execFileAsync('git', ['-C', safePath, 'worktree', 'prune'], {
          env,
          timeout: 30_000,
        });
        // Atualiza a branch padrão no working tree base de forma segura
        await execFileAsync(
          'git',
          ['-C', safePath, 'checkout', '-B', params.defaultBranch, `origin/${params.defaultBranch}`],
          { env, timeout: 60_000 },
        );
        await execFileAsync(
          'git',
          ['-C', safePath, 'reset', '--hard', `origin/${params.defaultBranch}`],
          { env, timeout: 60_000 },
        );
      });
    } catch (err) {
      throw new Error(this.sanitizeError(err, [params.auth.token]));
    }

    return this.getRepoMetadata(safePath);
  }

  async getRepoMetadata(localPath: string): Promise<RepoLocalMetadata> {
    const safePath = this.assertSafePath(localPath);
    let commitSha: string | null = null;
    let commitMessage: string | null = null;
    let diskSizeBytes = '0';

    try {
      const { stdout: shaOut } = await execFileAsync('git', ['-C', safePath, 'rev-parse', 'HEAD'], {
        timeout: 15_000,
      });
      commitSha = shaOut.trim() || null;
    } catch {
      commitSha = null;
    }

    try {
      const { stdout: msgOut } = await execFileAsync(
        'git',
        ['-C', safePath, 'log', '-1', '--pretty=%s'],
        { timeout: 15_000 },
      );
      commitMessage = msgOut.trim().slice(0, 250) || null;
    } catch {
      commitMessage = null;
    }

    try {
      const { stdout: duOut } = await execFileAsync('du', ['-sb', safePath], { timeout: 30_000 });
      const firstToken = duOut.trim().split(/\s+/)[0];
      if (firstToken && /^\d+$/.test(firstToken)) {
        diskSizeBytes = firstToken;
      }
    } catch (err) {
      this.logger.warn(
        `Não foi possível calcular espaço em disco de ${safePath}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    return { commitSha, commitMessage, diskSizeBytes };
  }

  async pruneWorktrees(localPath: string): Promise<void> {
    const safePath = this.assertSafePath(localPath);
    try {
      await access(path.join(safePath, '.git'));
      await execFileAsync('git', ['-C', safePath, 'worktree', 'prune'], { timeout: 15_000 });
    } catch {
      // Ignora caso o repo não exista mais no disco
    }
  }

  async removeRepositoryDir(localPath: string): Promise<void> {
    const safePath = this.assertSafePath(localPath);
    await rm(safePath, { recursive: true, force: true });
  }
}
