import { BadRequestException, Injectable } from '@nestjs/common';
import { execFile, spawn } from 'child_process';
import { existsSync } from 'fs';
import { readFile, rm } from 'fs/promises';
import * as path from 'path';
import { promisify } from 'util';
import {
  AiExecutionRequest,
  AiExecutionResult,
  AiModelInfo,
  AiProviderStatus,
  CliCommandSpec,
  IAiProviderDriver,
} from './ai-provider.interface';
import {
  findCliBinary,
  getLocalBinDir,
  getLocalPrefixDir,
  getRuntimeEnv,
  getRuntimeHome,
} from './cli-runtime.util';

const execFileAsync = promisify(execFile);

interface CodexCacheModel {
  slug?: string;
  display_name?: string;
  description?: string;
  visibility?: string;
  priority?: number;
  default_reasoning_level?: string;
  supported_reasoning_levels?: Array<{
    effort?: string;
    description?: string;
  }>;
}

interface CodexAppServerModel {
  id?: string;
  model?: string;
  displayName?: string;
  description?: string;
  hidden?: boolean;
  isDefault?: boolean;
  defaultReasoningEffort?: string;
  supportedReasoningEfforts?: Array<{
    reasoningEffort?: string;
    description?: string;
  }>;
}

@Injectable()
export class CodexCliDriver implements IAiProviderDriver {
  getInstallSpec(isUpdate: boolean): CliCommandSpec {
    const prefix = getLocalPrefixDir();
    const binDir = getLocalBinDir();
    const actionLabel = isUpdate ? 'Atualizando' : 'Instalando';

    return {
      command: 'bash',
      args: [
        '-c',
        [
          'set -euo pipefail',
          `mkdir -p "${binDir}"`,
          `echo "${actionLabel} OpenAI Codex CLI (@openai/codex)..."`,
          `npm install -g --prefix "${prefix}" @openai/codex@latest`,
          `echo ""`,
          `echo "Concluído. Versão ativa:"`,
          `"${binDir}/codex" --version || codex --version`,
        ].join('\n'),
      ],
      description: `${isUpdate ? 'Atualização' : 'Instalação'} do OpenAI Codex CLI`,
    };
  }

  getLoginSpec(): CliCommandSpec {
    const bin = findCliBinary('codex');
    if (!bin) {
      throw new BadRequestException(
        'O binário "codex" ainda não está instalado. Instale o CLI antes de autenticar.',
      );
    }

    return {
      command: bin,
      args: ['login', '--device-auth'],
      env: {
        BROWSER: '',
        DISPLAY: '',
      },
      description: 'Autenticação via código de dispositivo do OpenAI Codex CLI',
    };
  }

  async logout(): Promise<void> {
    const bin = findCliBinary('codex');
    if (bin) {
      await execFileAsync(bin, ['logout'], {
        env: getRuntimeEnv(),
        timeout: 10000,
      }).catch(() => undefined);
    }
    const authPath = path.join(getRuntimeHome(), '.codex', 'auth.json');
    await rm(authPath, { force: true }).catch(() => undefined);
  }

  async getStatus(): Promise<AiProviderStatus> {
    const bin = findCliBinary('codex');
    if (!bin) {
      return {
        installed: false,
        authenticated: false,
        binaryPath: null,
        details:
          'CLI não instalado. Clique em "Instalar" para configurar automaticamente no ambiente.',
      };
    }

    let version = '';
    try {
      const { stdout } = await execFileAsync(bin, ['--version'], {
        env: getRuntimeEnv(),
        timeout: 8000,
      });
      version = stdout.trim();
    } catch {
      // ignora
    }

    const home = getRuntimeHome();
    let hasAuth =
      existsSync(path.join(home, '.codex', 'auth.json')) || Boolean(process.env.OPENAI_API_KEY);
    let statusLine = '';

    try {
      const { stdout, stderr } = await execFileAsync(bin, ['login', 'status'], {
        env: getRuntimeEnv(),
        timeout: 8000,
      });
      const combined = `${stdout}\n${stderr}`.trim();
      if (combined && !/not logged in|unauthenticated|logged out/i.test(combined)) {
        hasAuth = true;
        statusLine = combined;
      }
    } catch {
      // mantém fallback por arquivo/env
    }

    return {
      installed: true,
      authenticated: hasAuth,
      binaryPath: bin,
      version: version || undefined,
      details: hasAuth
        ? `OpenAI Codex ${version || ''} pronto para uso.${statusLine ? ` (${statusLine})` : ''}`.trim()
        : `OpenAI Codex ${version || ''} instalado, aguardando autenticação. Clique em "Autenticar" para conectar sua conta.`.trim(),
    };
  }

  private queryLiveModelsViaAppServer(bin: string): Promise<AiModelInfo[]> {
    return new Promise<AiModelInfo[]>((resolve) => {
      let settled = false;
      const finish = (models: AiModelInfo[]) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          child.kill('SIGTERM');
        } catch {
          // ignora
        }
        resolve(models);
      };

      const child = spawn(bin, ['app-server'], {
        env: getRuntimeEnv(),
        stdio: ['pipe', 'pipe', 'ignore'],
      });

      const timer = setTimeout(() => finish([]), 10000);

      let buf = '';
      child.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        let idx: number;
        while ((idx = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;

          try {
            const msg = JSON.parse(line) as {
              id?: number;
              result?: { data?: CodexAppServerModel[] };
            };
            if (msg.id === 1) {
              child.stdin.write(
                `${JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} })}\n`,
              );
              child.stdin.write(
                `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'model/list', params: {} })}\n`,
              );
            } else if (msg.id === 2) {
              const rawList = Array.isArray(msg.result?.data) ? msg.result!.data! : [];
              const visible = rawList.filter((m) => !m.hidden && (m.model || m.id));
              visible.sort((a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)));

              const mapped: AiModelInfo[] = visible.map((m) => {
                const slug = (m.model || m.id)!;
                return {
                  slug,
                  displayName: m.displayName || slug,
                  description: m.description,
                  defaultEffort: m.defaultReasoningEffort || 'medium',
                  supportedEfforts: (m.supportedReasoningEfforts || [])
                    .filter((lvl) => Boolean(lvl.reasoningEffort))
                    .map((lvl) => ({
                      effort: lvl.reasoningEffort!,
                      description: lvl.description,
                    })),
                };
              });

              finish(mapped);
            }
          } catch {
            // ignora linhas não-JSON
          }
        }
      });

      child.on('error', () => finish([]));
      child.on('close', () => finish([]));

      try {
        child.stdin.write(
          `${JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { clientInfo: { name: 'trigger-ops', version: '1.0.0' } },
          })}\n`,
        );
      } catch {
        finish([]);
      }
    });
  }

  async listModelInfos(): Promise<AiModelInfo[]> {
    const bin = findCliBinary('codex');
    if (bin) {
      const liveModels = await this.queryLiveModelsViaAppServer(bin);
      if (liveModels.length > 0) {
        return liveModels;
      }
    }

    const cachePath = path.join(getRuntimeHome(), '.codex', 'models_cache.json');
    try {
      const raw = await readFile(cachePath, 'utf8');
      const parsed = JSON.parse(raw) as { models?: CodexCacheModel[] };
      const models = (parsed.models || [])
        .filter((m) => m.slug && m.visibility === 'list')
        .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999))
        .map((m) => ({
          slug: m.slug!,
          displayName: m.display_name || m.slug!,
          description: m.description,
          defaultEffort: m.default_reasoning_level || 'medium',
          supportedEfforts: (m.supported_reasoning_levels || [])
            .filter((lvl) => Boolean(lvl.effort))
            .map((lvl) => ({
              effort: lvl.effort!,
              description: lvl.description,
            })),
        }));

      if (models.length > 0) {
        return models;
      }
    } catch {
      // fallback se cache ainda não existir
    }

    return [
      {
        slug: 'gpt-6-luna',
        displayName: 'GPT-6-Luna',
        description: 'Fast and affordable model for easier tasks.',
        defaultEffort: 'medium',
        supportedEfforts: [
          { effort: 'low' },
          { effort: 'medium' },
          { effort: 'high' },
          { effort: 'xhigh' },
          { effort: 'max' },
        ],
      },
      {
        slug: 'gpt-5.4',
        displayName: 'GPT-5.4',
        defaultEffort: 'medium',
        supportedEfforts: [
          { effort: 'low' },
          { effort: 'medium' },
          { effort: 'high' },
          { effort: 'xhigh' },
        ],
      },
    ];
  }

  async listModels(): Promise<string[]> {
    const infos = await this.listModelInfos();
    return infos.map((m) => m.slug);
  }

  async execute(req: AiExecutionRequest): Promise<AiExecutionResult> {
    const bin = findCliBinary('codex');
    if (!bin) {
      return {
        status: 'ERROR',
        responseText: 'Binário "codex" não instalado no ambiente.',
        exitCode: -1,
      };
    }

    const args = ['exec', '-', '--skip-git-repo-check', '--ephemeral', '--json'];
    if (req.settings?.sandbox === true) {
      args.push('--approve-for-me');
    } else {
      args.push('--dangerously-bypass-approvals-and-sandbox');
    }

    if (req.model) {
      args.push('--model', req.model);
    }
    if (req.settings?.effort && typeof req.settings.effort === 'string') {
      args.push('-c', `model_reasoning_effort="${req.settings.effort}"`);
    }

    return new Promise<AiExecutionResult>((resolve) => {
      const child = spawn(bin, args, {
        cwd: req.workingDir,
        env: getRuntimeEnv(req.env),
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      req.onSpawn?.(child);

      try {
        child.stdin.write(req.prompt);
        child.stdin.end();
      } catch {
        // ignora erro se processo encerrar precocemente
      }

      let stdoutBuf = '';
      const agentMessages: string[] = [];
      const plainLines: string[] = [];
      const errLines: string[] = [];
      let explicitError = '';
      let tokenUsage: Record<string, unknown> | undefined;

      const timer = setTimeout(() => {
        child.kill('SIGTERM');
      }, req.timeoutSec * 1000);

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuf += chunk.toString('utf8');
        let idx: number;
        while ((idx = stdoutBuf.indexOf('\n')) !== -1) {
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (!line) continue;

          try {
            const ev = JSON.parse(line) as Record<string, unknown>;
            const evType = typeof ev.type === 'string' ? ev.type : '';

            if (evType === 'item.completed' && ev.item && typeof ev.item === 'object') {
              const item = ev.item as Record<string, unknown>;
              if (item.type === 'agent_message' && typeof item.text === 'string') {
                agentMessages.push(item.text);
                req.onLogLine(`[codex] Resposta gerada.`);
                continue;
              }
              if (item.type === 'command_execution' && typeof item.command === 'string') {
                req.onLogLine(`[codex] Comando executado: ${item.command}`);
                continue;
              }
            }

            if (evType === 'turn.completed' && ev.usage && typeof ev.usage === 'object') {
              tokenUsage = ev.usage as Record<string, unknown>;
              continue;
            }

            if (evType === 'error' && typeof ev.message === 'string') {
              explicitError = ev.message;
              req.onLogLine(`[codex:erro] ${ev.message}`);
              continue;
            }

            if (
              evType === 'turn.failed' &&
              ev.error &&
              typeof ev.error === 'object' &&
              typeof (ev.error as Record<string, unknown>).message === 'string'
            ) {
              explicitError = (ev.error as Record<string, unknown>).message as string;
              req.onLogLine(`[codex:falha] ${explicitError}`);
              continue;
            }

            if (evType && evType !== 'thread.started' && evType !== 'turn.started') {
              req.onLogLine(`[codex] ${evType}`);
            }
          } catch {
            plainLines.push(line);
            req.onLogLine(`[codex] ${line}`);
          }
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === 'Reading additional input from stdin...') continue;
          errLines.push(trimmed);
          req.onLogLine(`[stderr] ${trimmed}`);
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ status: 'ERROR', responseText: err.message, exitCode: -1 });
      });

      child.on('close', (code, signal) => {
        clearTimeout(timer);
        const exitCode = code ?? -1;
        const responseFromAgent = agentMessages.join('\n\n').trim();
        const fallbackPlain = plainLines.join('\n').trim();
        const errOutput = explicitError || errLines.join('\n').trim();

        const isCanceled = signal === 'SIGINT' || signal === 'SIGTERM';
        const isSuccess = !isCanceled && exitCode === 0 && !explicitError;

        resolve({
          status: isCanceled ? 'CANCELED' : isSuccess ? 'SUCCESS' : 'ERROR',
          responseText:
            responseFromAgent ||
            (isSuccess
              ? fallbackPlain || 'Execução concluída.'
              : errOutput || fallbackPlain || 'Falha na execução do Codex.'),
          tokenUsage,
          exitCode,
        });
      });
    });
  }
}
