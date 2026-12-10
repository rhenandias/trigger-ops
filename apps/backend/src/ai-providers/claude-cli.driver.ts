import { BadRequestException, Injectable } from '@nestjs/common';
import { execFile, spawn } from 'child_process';
import { existsSync } from 'fs';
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

const CLAUDE_EFFORTS = [
  { effort: 'low', description: 'Respostas rápidas com menor raciocínio' },
  { effort: 'medium', description: 'Equilíbrio padrão entre velocidade e profundidade' },
  { effort: 'high', description: 'Raciocínio aprofundado para tarefas complexas' },
  { effort: 'max', description: 'Profundidade máxima de raciocínio' },
];

const CLAUDE_MODELS: AiModelInfo[] = [
  {
    slug: 'default',
    displayName: 'Default (recommended)',
    description: 'Opus 5.5 · Best for everyday, complex tasks',
    defaultEffort: 'medium',
    supportedEfforts: CLAUDE_EFFORTS,
  },
  {
    slug: 'opus',
    displayName: 'Opus (Opus 5.5)',
    description: 'Best for everyday, complex tasks · ~2x usage vs Sonnet',
    defaultEffort: 'medium',
    supportedEfforts: CLAUDE_EFFORTS,
  },
  {
    slug: 'fable',
    displayName: 'Fable (Fable 5.2)',
    description: 'Most capable for your hardest and longest-running tasks · Requires usage credits',
    defaultEffort: 'medium',
    supportedEfforts: CLAUDE_EFFORTS,
  },
  {
    slug: 'sonnet',
    displayName: 'Sonnet (Sonnet 5.5)',
    description: 'Efficient for routine tasks',
    defaultEffort: 'medium',
    supportedEfforts: CLAUDE_EFFORTS,
  },
  {
    slug: 'haiku',
    displayName: 'Haiku (Haiku 5.5)',
    description: 'Fastest for quick answers',
    defaultEffort: 'low',
    supportedEfforts: CLAUDE_EFFORTS,
  },
];

@Injectable()
export class ClaudeCliDriver implements IAiProviderDriver {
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
          `echo "${actionLabel} Claude Code CLI (@anthropic-ai/claude-code)..."`,
          `npm install -g --prefix "${prefix}" @anthropic-ai/claude-code@latest`,
          `echo ""`,
          `echo "Concluído. Versão ativa:"`,
          `"${binDir}/claude" --version || claude --version`,
        ].join('\n'),
      ],
      description: `${isUpdate ? 'Atualização' : 'Instalação'} do Claude Code CLI`,
    };
  }

  getLoginSpec(): CliCommandSpec {
    const bin = findCliBinary('claude');
    if (!bin) {
      throw new BadRequestException(
        'O binário "claude" ainda não está instalado. Instale o CLI antes de autenticar.',
      );
    }

    return {
      command: bin,
      args: ['auth', 'login'],
      env: {
        BROWSER: '',
        DISPLAY: '',
      },
      description: 'Autenticação interativa do Claude Code CLI',
    };
  }

  async logout(): Promise<void> {
    const bin = findCliBinary('claude');
    if (bin) {
      await execFileAsync(bin, ['auth', 'logout'], {
        env: getRuntimeEnv(),
        timeout: 10000,
      }).catch(() => undefined);
    }
  }

  async getStatus(): Promise<AiProviderStatus> {
    const bin = findCliBinary('claude');
    if (!bin) {
      return {
        installed: false,
        authenticated: false,
        binaryPath: null,
        details: 'CLI não instalado. Clique em "Instalar" para configurar automaticamente no ambiente.',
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

    let hasAuth = Boolean(process.env.ANTHROPIC_API_KEY);
    let accountSummary = '';

    try {
      const { stdout } = await execFileAsync(bin, ['auth', 'status'], {
        env: getRuntimeEnv(),
        timeout: 8000,
      });
      const jsonStart = stdout.indexOf('{');
      const jsonEnd = stdout.lastIndexOf('}');
      if (jsonStart !== -1 && jsonEnd > jsonStart) {
        const parsed = JSON.parse(stdout.slice(jsonStart, jsonEnd + 1)) as {
          loggedIn?: boolean;
          email?: string;
          subscriptionType?: string;
          authMethod?: string;
        };
        if (parsed.loggedIn === true) {
          hasAuth = true;
          const parts = [
            parsed.email,
            parsed.subscriptionType ? `plano ${parsed.subscriptionType}` : undefined,
            parsed.authMethod,
          ].filter(Boolean);
          if (parts.length > 0) {
            accountSummary = `Autenticado (${parts.join(' · ')}).`;
          }
        }
      }
    } catch {
      const home = getRuntimeHome();
      hasAuth =
        hasAuth ||
        existsSync(path.join(home, '.claude', '.credentials.json'));
    }

    return {
      installed: true,
      authenticated: hasAuth,
      binaryPath: bin,
      version: version || undefined,
      details: hasAuth
        ? `Claude Code ${version || ''} pronto para uso. ${accountSummary}`.trim()
        : `Claude Code ${version || ''} instalado, aguardando autenticação. Clique em "Autenticar" para conectar sua conta.`.trim(),
    };
  }

  async listModelInfos(): Promise<AiModelInfo[]> {
    return CLAUDE_MODELS;
  }

  async listModels(): Promise<string[]> {
    return CLAUDE_MODELS.map((m) => m.slug);
  }

  async execute(req: AiExecutionRequest): Promise<AiExecutionResult> {
    const bin = findCliBinary('claude');
    if (!bin) {
      return {
        status: 'ERROR',
        responseText: 'Binário "claude" não instalado no ambiente.',
        exitCode: -1,
      };
    }

    const args = ['-p', req.prompt, '--output-format', 'json'];
    if (req.model && req.model !== 'default') {
      args.push('--model', req.model);
    }
    if (req.settings?.effort && typeof req.settings.effort === 'string') {
      args.push('--effort', req.settings.effort);
    }

    return new Promise<AiExecutionResult>((resolve) => {
      const child = spawn(bin, args, {
        cwd: req.workingDir,
        env: getRuntimeEnv(req.env),
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      req.onSpawn?.(child);

      let out = '';
      const errLines: string[] = [];
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
      }, req.timeoutSec * 1000);

      child.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        out += text;
        for (const line of text.split(/\r?\n/)) {
          if (line.trim()) req.onLogLine(`[claude] ${line.slice(0, 400)}`);
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          if (line.trim()) {
            errLines.push(line);
            req.onLogLine(`[stderr] ${line}`);
          }
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ status: 'ERROR', responseText: err.message, exitCode: -1 });
      });

      child.on('close', (code, signal) => {
        clearTimeout(timer);
        const exitCode = code ?? -1;
        let responseText = out.trim();
        let tokenUsage: Record<string, unknown> | undefined;
        let isError = exitCode !== 0;

        try {
          const parsed = JSON.parse(out) as Record<string, unknown>;
          if (typeof parsed.result === 'string') responseText = parsed.result;
          if (parsed.usage && typeof parsed.usage === 'object') {
            tokenUsage = parsed.usage as Record<string, unknown>;
          }
          if (parsed.is_error === true) isError = true;
        } catch {
          // mantém texto bruto
        }

        const errOutput = errLines.join('\n').trim();
        resolve({
          status:
            signal === 'SIGINT' || signal === 'SIGTERM'
              ? 'CANCELED'
              : !isError
                ? 'SUCCESS'
                : 'ERROR',
          responseText:
            responseText || (isError && errOutput ? errOutput : 'Execução concluída.'),
          tokenUsage,
          exitCode,
        });
      });
    });
  }
}
