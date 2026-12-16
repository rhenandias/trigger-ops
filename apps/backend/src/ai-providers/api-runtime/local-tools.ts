import { tool } from 'ai';
import { ChildProcess, spawn } from 'child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'fs/promises';
import * as path from 'path';
import { z } from 'zod';

const MAX_TOOL_OUTPUT_CHARS = 24_000;
const MAX_READ_FILE_CHARS = 32_000;
const MAX_LIST_ENTRIES = 200;

export interface LocalToolsContext {
  workingDir: string;
  env: Record<string, string>;
  providerLabel: string;
  abortSignal: AbortSignal;
  defaultCommandTimeoutSec: number;
  onLogLine: (line: string) => void;
  onSpawn?: (child: ChildProcess) => void;
}

function truncateText(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const head = Math.floor(limit * 0.65);
  const tail = limit - head;
  return `${text.slice(0, head)}\n\n... [truncado: ${text.length - limit} caracteres omitidos] ...\n\n${text.slice(-tail)}`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function singleLinePreview(text: string, maxLen = 180): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

function expandEnvVars(rawPath: string, env: Record<string, string>): string {
  return rawPath.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (match, braced, bare) => {
    const key = (braced || bare) as string;
    if (key in env) return env[key];
    return match;
  });
}

function resolveTargetPath(rawPath: string, workingDir: string, env: Record<string, string>): string {
  const expanded = expandEnvVars(rawPath.trim(), env);
  if (path.isAbsolute(expanded)) return path.normalize(expanded);
  return path.resolve(workingDir, expanded);
}

function runShellCommand(params: {
  command: string;
  cwd: string;
  env: Record<string, string>;
  timeoutSec: number;
  abortSignal: AbortSignal;
  onSpawn?: (child: ChildProcess) => void;
}): Promise<{ exitCode: number; stdout: string; stderr: string; timedOut: boolean; aborted: boolean }> {
  return new Promise((resolve) => {
    if (params.abortSignal.aborted) {
      resolve({ exitCode: -1, stdout: '', stderr: 'Execução cancelada.', timedOut: false, aborted: true });
      return;
    }

    const child = spawn('bash', ['-lc', params.command], {
      cwd: params.cwd,
      env: { ...process.env, ...params.env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    params.onSpawn?.(child);

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let aborted = false;
    let settled = false;

    const killChild = () => {
      if (child.killed) return;
      child.kill('SIGINT');
      setTimeout(() => {
        if (!child.killed) child.kill('SIGTERM');
      }, 1500);
    };

    const onAbort = () => {
      aborted = true;
      killChild();
    };
    params.abortSignal.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      killChild();
    }, Math.max(1, params.timeoutSec) * 1000);

    const finalize = (code: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      params.abortSignal.removeEventListener('abort', onAbort);
      resolve({
        exitCode: code,
        stdout: truncateText(stdout, MAX_TOOL_OUTPUT_CHARS),
        stderr: truncateText(stderr, MAX_TOOL_OUTPUT_CHARS),
        timedOut,
        aborted,
      });
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_TOOL_OUTPUT_CHARS * 2) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_TOOL_OUTPUT_CHARS * 2) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err) => {
      stderr += `\n${err.message}`;
      finalize(-1);
    });

    child.on('close', (code) => {
      finalize(code ?? -1);
    });
  });
}

export function createLocalAgentTools(ctx: LocalToolsContext) {
  return {
    run_shell: tool({
      description:
        'Executa um comando shell (bash) no ambiente da automação com todas as credenciais e variáveis de ambiente ($TRG_RUN_DIR, $TRG_ARTIFACTS_DIR, $TRG_SKIP_NOTIFY_FILE, $TRG_SSH_CONFIG, $PGSERVICEFILE, $TRG_PG_DATABASES_JSON, etc.) já carregadas.',
      inputSchema: z.object({
        command: z.string().min(1).describe('Comando bash a executar.'),
        cwd: z
          .string()
          .optional()
          .describe('Diretório de trabalho opcional (padrão: $TRG_RUN_DIR).'),
        timeoutSec: z
          .number()
          .int()
          .min(1)
          .max(600)
          .optional()
          .describe('Timeout em segundos para este comando (padrão: 60).'),
      }),
      execute: async ({ command, cwd, timeoutSec }) => {
        const preview = command.replace(/\s+/g, ' ').trim().slice(0, 140);
        ctx.onLogLine(`[${ctx.providerLabel}] run_shell: ${preview}`);
        const effectiveCwd = cwd
          ? resolveTargetPath(cwd, ctx.workingDir, ctx.env)
          : ctx.workingDir;
        const effectiveTimeout = Math.min(
          timeoutSec ?? ctx.defaultCommandTimeoutSec,
          ctx.defaultCommandTimeoutSec,
        );
        const startedAt = Date.now();
        const res = await runShellCommand({
          command,
          cwd: effectiveCwd,
          env: ctx.env,
          timeoutSec: effectiveTimeout,
          abortSignal: ctx.abortSignal,
          onSpawn: ctx.onSpawn,
        });
        const elapsed = formatDuration(Date.now() - startedAt);
        if (res.aborted) {
          ctx.onLogLine(`[${ctx.providerLabel}] run_shell -> cancelado (${elapsed})`);
        } else if (res.timedOut) {
          ctx.onLogLine(
            `[${ctx.providerLabel}] run_shell -> timeout após ${effectiveTimeout}s (exit ${res.exitCode})`,
          );
        } else if (res.exitCode === 0) {
          const outBytes = Buffer.byteLength(res.stdout, 'utf8');
          const errBytes = Buffer.byteLength(res.stderr, 'utf8');
          const errInfo = errBytes > 0 ? `, stderr: ${errBytes}B` : '';
          ctx.onLogLine(
            `[${ctx.providerLabel}] run_shell -> ok (exit 0, ${elapsed}, stdout: ${outBytes}B${errInfo})`,
          );
        } else {
          const detail = singleLinePreview(res.stderr || res.stdout);
          ctx.onLogLine(
            `[${ctx.providerLabel}] run_shell -> erro (exit ${res.exitCode}, ${elapsed})${detail ? `: ${detail}` : ''}`,
          );
        }
        return {
          exitCode: res.exitCode,
          timedOut: res.timedOut,
          aborted: res.aborted,
          stdout: res.stdout,
          stderr: res.stderr,
        };
      },
    }),

    read_file: tool({
      description:
        'Lê o conteúdo de um arquivo de texto. Aceita caminhos absolutos, relativos a $TRG_RUN_DIR ou com variáveis como $TRG_WEBHOOK_PAYLOAD_FILE.',
      inputSchema: z.object({
        filePath: z.string().min(1).describe('Caminho do arquivo a ler.'),
        startLine: z.number().int().min(1).optional().describe('Linha inicial (1-based).'),
        endLine: z.number().int().min(1).optional().describe('Linha final (1-based, inclusiva).'),
      }),
      execute: async ({ filePath, startLine, endLine }) => {
        const resolved = resolveTargetPath(filePath, ctx.workingDir, ctx.env);
        try {
          const content = await readFile(resolved, 'utf8');
          const lines = content.split('\n');
          const from = startLine ? Math.max(1, startLine) : 1;
          const to = endLine ? Math.min(lines.length, endLine) : lines.length;
          const sliced = lines.slice(from - 1, to).join('\n');
          ctx.onLogLine(
            `[${ctx.providerLabel}] read_file: ${resolved} -> ok (linhas ${from}-${to}/${lines.length})`,
          );
          return {
            ok: true,
            path: resolved,
            totalLines: lines.length,
            startLine: from,
            endLine: to,
            content: truncateText(sliced, MAX_READ_FILE_CHARS),
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          ctx.onLogLine(
            `[${ctx.providerLabel}] read_file: ${resolved} -> erro: ${singleLinePreview(message)}`,
          );
          return {
            ok: false,
            path: resolved,
            error: message,
          };
        }
      },
    }),

    write_file: tool({
      description:
        'Cria ou sobrescreve um arquivo de texto (criando diretórios pai automaticamente). Ideal para salvar artefatos em $TRG_ARTIFACTS_DIR ou criar $TRG_SKIP_NOTIFY_FILE.',
      inputSchema: z.object({
        filePath: z.string().min(1).describe('Caminho do arquivo a gravar.'),
        content: z.string().describe('Conteúdo completo do arquivo.'),
      }),
      execute: async ({ filePath, content }) => {
        const resolved = resolveTargetPath(filePath, ctx.workingDir, ctx.env);
        try {
          await mkdir(path.dirname(resolved), { recursive: true });
          await writeFile(resolved, content, 'utf8');
          const bytesWritten = Buffer.byteLength(content, 'utf8');
          ctx.onLogLine(`[${ctx.providerLabel}] write_file: ${resolved} -> ok (${bytesWritten}B)`);
          return { ok: true, path: resolved, bytesWritten };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          ctx.onLogLine(
            `[${ctx.providerLabel}] write_file: ${resolved} -> erro: ${singleLinePreview(message)}`,
          );
          return {
            ok: false,
            path: resolved,
            error: message,
          };
        }
      },
    }),

    edit_file: tool({
      description:
        'Substitui um trecho exato de texto em um arquivo existente. Útil para ajustes cirúrgicos em arquivos de repositórios ou artefatos.',
      inputSchema: z.object({
        filePath: z.string().min(1).describe('Caminho do arquivo a editar.'),
        target: z.string().min(1).describe('Trecho exato atual no arquivo.'),
        replacement: z.string().describe('Novo texto que substituirá o trecho.'),
      }),
      execute: async ({ filePath, target, replacement }) => {
        const resolved = resolveTargetPath(filePath, ctx.workingDir, ctx.env);
        try {
          const current = await readFile(resolved, 'utf8');
          if (!current.includes(target)) {
            ctx.onLogLine(
              `[${ctx.providerLabel}] edit_file: ${resolved} -> erro: trecho alvo (target) não encontrado no arquivo.`,
            );
            return {
              ok: false,
              path: resolved,
              error: 'Trecho alvo (target) não encontrado no arquivo.',
            };
          }
          const updated = current.replace(target, replacement);
          await writeFile(resolved, updated, 'utf8');
          ctx.onLogLine(`[${ctx.providerLabel}] edit_file: ${resolved} -> ok`);
          return { ok: true, path: resolved };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          ctx.onLogLine(
            `[${ctx.providerLabel}] edit_file: ${resolved} -> erro: ${singleLinePreview(message)}`,
          );
          return {
            ok: false,
            path: resolved,
            error: message,
          };
        }
      },
    }),

    list_files: tool({
      description: 'Lista arquivos e subdiretórios em um diretório específico.',
      inputSchema: z.object({
        dirPath: z
          .string()
          .optional()
          .describe('Caminho do diretório (padrão: $TRG_RUN_DIR).'),
      }),
      execute: async ({ dirPath }) => {
        const resolved = dirPath
          ? resolveTargetPath(dirPath, ctx.workingDir, ctx.env)
          : ctx.workingDir;
        try {
          const entries = await readdir(resolved, { withFileTypes: true });
          const sliced = entries.slice(0, MAX_LIST_ENTRIES);
          const items = await Promise.all(
            sliced.map(async (entry) => {
              const full = path.join(resolved, entry.name);
              let size: number | undefined;
              if (entry.isFile()) {
                const st = await stat(full).catch(() => null);
                size = st?.size;
              }
              return {
                name: entry.name,
                type: entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : 'other',
                ...(size !== undefined ? { size } : {}),
              };
            }),
          );
          const truncatedLabel = entries.length > MAX_LIST_ENTRIES ? ', truncado' : '';
          ctx.onLogLine(
            `[${ctx.providerLabel}] list_files: ${resolved} -> ok (${entries.length} itens${truncatedLabel})`,
          );
          return {
            ok: true,
            path: resolved,
            total: entries.length,
            truncated: entries.length > MAX_LIST_ENTRIES,
            items,
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          ctx.onLogLine(
            `[${ctx.providerLabel}] list_files: ${resolved} -> erro: ${singleLinePreview(message)}`,
          );
          return {
            ok: false,
            path: resolved,
            error: message,
          };
        }
      },
    }),
  };
}
