import { BadRequestException, Injectable } from '@nestjs/common';
import { execFile, spawn } from 'child_process';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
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
import { findCliBinary, getLocalBinDir, getRuntimeEnv, getRuntimeHome } from './cli-runtime.util';

const execFileAsync = promisify(execFile);

@Injectable()
export class AgyCliDriver implements IAiProviderDriver {
  private getSettingsPath(): string {
    return path.join(getRuntimeHome(), '.gemini', 'antigravity-cli', 'settings.json');
  }

  async readAgySettings(): Promise<Record<string, unknown>> {
    try {
      const content = await readFile(this.getSettingsPath(), 'utf8');
      return JSON.parse(content) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  async syncPermissionsToSettingsFile(
    permissionsAllow: string[],
    permissionsDeny: string[],
  ): Promise<void> {
    const filePath = this.getSettingsPath();
    await mkdir(path.dirname(filePath), { recursive: true });
    const current = await this.readAgySettings();
    const currentPerms = (current.permissions as Record<string, unknown>) || {};
    const next = {
      ...current,
      permissions: {
        ...currentPerms,
        allow: permissionsAllow,
        deny: permissionsDeny,
      },
    };
    await writeFile(filePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  }

  getInstallSpec(isUpdate: boolean): CliCommandSpec {
    const binDir = getLocalBinDir();
    if (isUpdate && findCliBinary('agy')) {
      return {
        command: 'bash',
        args: [
          '-c',
          [
            'set -euo pipefail',
            `mkdir -p "${binDir}"`,
            `echo "Atualizando Antigravity CLI (agy)..."`,
            `if ! agy update; then`,
            `  echo "Reinstalando binário mais recente..."`,
            `  rm -f "${binDir}/agy"`,
            `  curl -fsSL https://antigravity.google/cli/install.sh | bash -s -- --dir "${binDir}"`,
            `fi`,
            `echo ""`,
            `echo "Versão ativa:"`,
            `"${binDir}/agy" --version || agy --version`,
          ].join('\n'),
        ],
        description: 'Atualização do Antigravity CLI (agy)',
      };
    }

    return {
      command: 'bash',
      args: [
        '-c',
        [
          'set -euo pipefail',
          `mkdir -p "${binDir}"`,
          `rm -f "${binDir}/agy"`,
          `echo "Baixando e instalando Antigravity CLI (agy)..."`,
          `curl -fsSL https://antigravity.google/cli/install.sh | bash -s -- --dir "${binDir}"`,
          `echo ""`,
          `echo "Instalação concluída. Versão ativa:"`,
          `"${binDir}/agy" --version`,
        ].join('\n'),
      ],
      description: 'Instalação do Antigravity CLI (agy)',
    };
  }

  getLoginSpec(): CliCommandSpec {
    const bin = findCliBinary('agy');
    if (!bin) {
      throw new BadRequestException(
        'O binário "agy" ainda não está instalado. Instale o CLI antes de autenticar.',
      );
    }

    return {
      command: bin,
      args: ['login', '--no-browser'],
      env: {
        BROWSER: '',
        DISPLAY: '',
      },
      description: 'Autenticação interativa do Antigravity CLI (agy)',
    };
  }

  async logout(): Promise<void> {
    const bin = findCliBinary('agy');
    if (bin) {
      await execFileAsync(bin, ['logout'], {
        env: getRuntimeEnv(),
        timeout: 10000,
      }).catch(() => undefined);
    }
    const tokenPath = path.join(
      getRuntimeHome(),
      '.gemini',
      'antigravity-cli',
      'antigravity-oauth-token',
    );
    await rm(tokenPath, { force: true }).catch(() => undefined);
  }

  async getStatus(): Promise<AiProviderStatus> {
    const bin = findCliBinary('agy');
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
      // ignora falha de versão
    }

    const settings = await this.readAgySettings();
    const hasGeminiApiKeyMode =
      settings.modelProvider === 'gemini' && Boolean(process.env.GEMINI_API_KEY);
    const hasAdcMode = process.env.AGY_ADC_AUTH === 'true';

    let signedInLine = '';
    let isSignedIn = hasGeminiApiKeyMode || hasAdcMode;

    if (!isSignedIn) {
      try {
        const { stdout, stderr } = await execFileAsync(bin, ['login', '--status'], {
          env: getRuntimeEnv(),
          timeout: 8000,
        });
        signedInLine = `${stdout}\n${stderr}`.trim();
        isSignedIn = true;
      } catch {
        isSignedIn = false;
      }
    }

    if (!isSignedIn) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: bin,
        version: version || undefined,
        details: `Antigravity CLI ${version ? `(${version}) ` : ''}instalado, aguardando autenticação. Clique em "Autenticar" para conectar sua conta.`,
      };
    }

    let usageSummary = '';
    try {
      const { stdout, stderr } = await execFileAsync(bin, ['usage'], {
        env: getRuntimeEnv(),
        timeout: 12000,
      });
      const combined = `${stdout}\n${stderr}`.trim();
      if (
        combined &&
        !/not authenticated|authentication required|please login|sign in/i.test(combined)
      ) {
        usageSummary = combined;
      }
    } catch {
      // mantém status autenticado obtido por login --status
    }

    const detailParts = [
      signedInLine ||
        (hasGeminiApiKeyMode
          ? 'Autenticado via GEMINI_API_KEY.'
          : hasAdcMode
            ? 'Autenticado via Google Cloud ADC.'
            : 'Antigravity CLI autenticado e pronto.'),
      usageSummary,
    ].filter(Boolean);

    return {
      installed: true,
      authenticated: true,
      binaryPath: bin,
      version: version || undefined,
      details: detailParts.join('\n\n'),
    };
  }

  async listModelInfos(): Promise<AiModelInfo[]> {
    const bin = findCliBinary('agy');
    if (!bin) return [];

    try {
      const { stdout } = await execFileAsync(bin, ['models'], {
        env: getRuntimeEnv(),
        timeout: 15000,
      });
      const seen = new Set<string>();
      const infos: AiModelInfo[] = [];

      for (const rawLine of stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (
          !line ||
          line.toLowerCase().startsWith('fetching') ||
          line.toLowerCase().startsWith('available') ||
          line.startsWith('---')
        ) {
          continue;
        }
        const parts = line.split(/\t|\s{2,}/).map((p) => p.trim()).filter(Boolean);
        const slug = parts[0];
        if (!slug || !/^[a-z0-9][a-z0-9._-]+$/i.test(slug) || seen.has(slug)) {
          continue;
        }
        seen.add(slug);
        infos.push({
          slug,
          displayName: parts[1] || slug,
        });
      }

      return infos;
    } catch {
      return [];
    }
  }

  async listModels(): Promise<string[]> {
    const infos = await this.listModelInfos();
    return infos.map((m) => m.slug);
  }

  async execute(req: AiExecutionRequest): Promise<AiExecutionResult> {
    const bin = findCliBinary('agy');
    if (!bin) {
      return {
        status: 'ERROR',
        responseText: 'Binário "agy" não instalado no ambiente.',
        exitCode: -1,
      };
    }

    const args: string[] = [
      '-p',
      req.prompt,
      '--output-format',
      'stream-json',
      '--print-timeout',
      `${req.timeoutSec}s`,
    ];

    if (req.model) {
      args.push('--model', req.model);
    }
    if (req.settings?.sandbox === true) {
      args.push('--sandbox');
    }
    const permissionsAllow = Array.isArray(req.settings?.permissionsAllow)
      ? (req.settings.permissionsAllow as string[]).filter((r) => typeof r === 'string' && r.trim())
      : [];
    const permissionsDeny = Array.isArray(req.settings?.permissionsDeny)
      ? (req.settings.permissionsDeny as string[]).filter((r) => typeof r === 'string' && r.trim())
      : [];
    if (permissionsAllow.length === 0 && permissionsDeny.length === 0) {
      args.push('--dangerously-skip-permissions');
    }
    const modelAlreadyHasEffort =
      typeof req.model === 'string' && /-(low|medium|high|xhigh|max)$/i.test(req.model);
    if (!modelAlreadyHasEffort && req.settings?.effort && typeof req.settings.effort === 'string') {
      args.push('--effort', req.settings.effort);
    }

    return new Promise<AiExecutionResult>((resolve) => {
      const child = spawn(bin, args, {
        cwd: req.workingDir,
        env: getRuntimeEnv(req.env),
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      req.onSpawn?.(child);

      let stdoutBuf = '';
      let finalResponse = '';
      let streamedResponse = '';
      let finalStatus: AiExecutionResult['status'] = 'SUCCESS';
      let tokenUsage: Record<string, unknown> | undefined;
      let structuredOutput: Record<string, unknown> | undefined;
      const loggedSteps = new Set<string>();
      const errLines: string[] = [];

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuf += chunk.toString('utf8');
        let idx: number;
        while ((idx = stdoutBuf.indexOf('\n')) !== -1) {
          const line = stdoutBuf.slice(0, idx).trim();
          stdoutBuf = stdoutBuf.slice(idx + 1);
          if (!line) continue;

          try {
            const parsed = JSON.parse(line) as Record<string, unknown>;

            if (typeof parsed.response === 'string' && parsed.response.trim()) {
              finalResponse = parsed.response;
            } else if (typeof parsed.result === 'string' && parsed.result.trim()) {
              finalResponse = parsed.result;
            }

            if (parsed.usage && typeof parsed.usage === 'object') {
              tokenUsage = parsed.usage as Record<string, unknown>;
            }
            if (parsed.structured_output && typeof parsed.structured_output === 'object') {
              structuredOutput = parsed.structured_output as Record<string, unknown>;
            }
            if (typeof parsed.status === 'string' && parsed.status !== 'SUCCESS') {
              finalStatus = parsed.status === 'CANCELED' ? 'CANCELED' : 'ERROR';
            }

            if (
              parsed.event === 'step_update' &&
              parsed.step_update &&
              typeof parsed.step_update === 'object'
            ) {
              const su = parsed.step_update as Record<string, unknown>;
              const stepIndex = su.step_index ?? '?';
              const stepType = String(su.step_type || 'step');
              const state = String(su.state || '');

              if (stepType === 'agent_response') {
                if (typeof su.text_delta === 'string') {
                  streamedResponse += su.text_delta;
                } else if (typeof su.text === 'string' && !streamedResponse) {
                  streamedResponse = su.text;
                }
                const key = `step-${stepIndex}-agent_response`;
                if (!loggedSteps.has(key)) {
                  loggedSteps.add(key);
                  req.onLogLine('[agy] Redigindo resposta final...');
                }
                continue;
              }

              const key = `step-${stepIndex}-${stepType}-${state}`;
              if (!loggedSteps.has(key)) {
                loggedSteps.add(key);
                const toolName =
                  typeof su.tool_name === 'string'
                    ? ` (${su.tool_name})`
                    : typeof su.name === 'string'
                      ? ` (${su.name})`
                      : '';
                req.onLogLine(
                  `[agy] Etapa #${String(stepIndex)}: ${stepType}${toolName}${state ? ` [${state}]` : ''}`,
                );
              }
              continue;
            }

            if (typeof parsed.message === 'string') {
              req.onLogLine(`[agy] ${parsed.message}`);
            } else if (typeof parsed.event === 'string') {
              if (parsed.event !== 'heartbeat' && parsed.event !== 'ping') {
                req.onLogLine(`[agy] Evento: ${parsed.event}`);
              }
            } else if (typeof parsed.type === 'string') {
              req.onLogLine(`[agy:${parsed.type}] ${line.slice(0, 240)}`);
            } else {
              req.onLogLine(line.slice(0, 300));
            }
          } catch {
            req.onLogLine(line);
          }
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
        req.onLogLine(`[erro] Falha ao iniciar agy: ${err.message}`);
        resolve({
          status: 'ERROR',
          responseText: `Erro ao iniciar agy: ${err.message}`,
          exitCode: -1,
        });
      });

      child.on('close', (code, signal) => {
        const exitCode = code ?? (signal ? 130 : -1);
        if (signal === 'SIGINT' || signal === 'SIGTERM') {
          finalStatus = 'CANCELED';
        } else if (exitCode !== 0 && finalStatus === 'SUCCESS') {
          finalStatus = 'ERROR';
        }
        const errOutput = errLines.join('\n').trim();
        const combinedResponse = (finalResponse || streamedResponse).trim();
        const permissionBlocked =
          !combinedResponse && /no output produced\s*[—-]\s*a tool required/i.test(errOutput);
        if (permissionBlocked && finalStatus === 'SUCCESS') {
          finalStatus = 'ERROR';
        }
        resolve({
          status: finalStatus,
          responseText:
            combinedResponse ||
            (finalStatus === 'SUCCESS'
              ? 'Execução concluída.'
              : errOutput || 'Falha na execução do agy.'),
          structuredOutput,
          tokenUsage,
          exitCode: permissionBlocked && exitCode === 0 ? 1 : exitCode,
        });
      });
    });
  }
}
