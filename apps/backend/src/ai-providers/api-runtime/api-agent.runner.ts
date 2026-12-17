import { generateText, LanguageModel, stepCountIs, UserContent } from 'ai';
import { readFile } from 'fs/promises';
import {
  isImageMimeOrExt,
  isOfficeExtractableExt,
  isPdfMimeOrExt,
} from '../../attachments/attachment-formats.util';
import {
  extractOfficeText,
  extractPdfText,
} from '../../attachments/attachment-parser.util';
import {
  AiExecutionRequest,
  AiExecutionResult,
  AiInputAttachment,
} from '../ai-provider.interface';
import {
  createLocalAgentTools,
  supportsNativeImageMultimodal,
  supportsNativePdfMultimodal,
} from './local-tools';

const DEFAULT_MAX_TURNS = 25;
const MAX_INLINE_TEXT_PER_ATTACHMENT = 48_000;
const MAX_INLINE_BINARY_BYTES = 15 * 1024 * 1024; // 15 MB

async function buildNoToolsMultimodalUserContent(params: {
  prompt: string;
  attachments: AiInputAttachment[];
  providerLabel: string;
  modelSlug?: string | null;
  onLogLine: (line: string) => void;
}): Promise<UserContent> {
  const { prompt, attachments, providerLabel, modelSlug, onLogLine } = params;
  const parts: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; image: Buffer; mediaType?: string }
    | { type: 'file'; data: Buffer; mediaType: string; filename?: string }
  > = [{ type: 'text', text: prompt }];

  for (const att of attachments) {
    try {
      if (isImageMimeOrExt(att.mimeType, att.extension)) {
        if (
          supportsNativeImageMultimodal(providerLabel, modelSlug) &&
          att.sizeBytes <= MAX_INLINE_BINARY_BYTES
        ) {
          const buf = await readFile(att.runtimePath);
          parts.push({
            type: 'image',
            image: buf,
            mediaType: att.mimeType,
          });
          onLogLine(
            `[${providerLabel}] Anexo de imagem injetado via mensagem multimodal: ${att.filename}`,
          );
        } else {
          parts.push({
            type: 'text',
            text: `\n\n[Nota: anexo de imagem "${att.filename}" não pôde ser anexado diretamente para este modelo/tamanho.]`,
          });
        }
        continue;
      }

      if (isPdfMimeOrExt(att.mimeType, att.extension)) {
        if (
          supportsNativePdfMultimodal(providerLabel) &&
          att.sizeBytes <= MAX_INLINE_BINARY_BYTES
        ) {
          const buf = await readFile(att.runtimePath);
          parts.push({
            type: 'file',
            data: buf,
            mediaType: 'application/pdf',
            filename: att.filename,
          });
          onLogLine(
            `[${providerLabel}] Anexo PDF injetado via FilePart multimodal nativo: ${att.filename}`,
          );
        } else {
          const extracted = await extractPdfText(att.runtimePath);
          const body = extracted.ok && extracted.text
            ? extracted.text.slice(0, MAX_INLINE_TEXT_PER_ATTACHMENT)
            : '[Não foi possível extrair camada de texto deste PDF.]';
          parts.push({
            type: 'text',
            text: `\n\n--- [Conteúdo extraído do PDF: ${att.filename}] ---\n${body}`,
          });
          onLogLine(`[${providerLabel}] Anexo PDF injetado via texto extraído: ${att.filename}`);
        }
        continue;
      }

      if (isOfficeExtractableExt(att.extension)) {
        let extractedText = '';
        if (att.extractedTextPath) {
          extractedText = await readFile(att.extractedTextPath, 'utf8').catch(() => '');
        }
        if (!extractedText) {
          const res = await extractOfficeText(
            att.runtimePath,
            att.extension.toLowerCase() === '.xlsx' ? 'xlsx' : 'docx',
          );
          extractedText = res.text;
        }
        parts.push({
          type: 'text',
          text: `\n\n--- [Conteúdo extraído do anexo: ${att.filename}] ---\n${extractedText.slice(0, MAX_INLINE_TEXT_PER_ATTACHMENT)}`,
        });
        onLogLine(`[${providerLabel}] Anexo Office extraído e injetado: ${att.filename}`);
        continue;
      }

      if (!att.isBinary) {
        const raw = await readFile(att.runtimePath, 'utf8');
        parts.push({
          type: 'text',
          text: `\n\n--- [Conteúdo do anexo: ${att.filename}] ---\n${raw.slice(0, MAX_INLINE_TEXT_PER_ATTACHMENT)}`,
        });
        onLogLine(`[${providerLabel}] Anexo textual injetado: ${att.filename}`);
      }
    } catch (err) {
      onLogLine(
        `[${providerLabel}] Aviso: falha ao carregar anexo "${att.filename}": ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  return parts;
}

export interface RunApiAgentParams {
  model: LanguageModel;
  providerLabel: string;
  req: AiExecutionRequest;
  providerOptions?: Record<string, Record<string, any>>;
  maxOutputTokens?: number;
}

function buildSystemPrompt(workingDir: string, enableTools: boolean): string {
  const base = [
    'Você é um agente operacional autônomo executando dentro do Trigger Ops.',
    'Siga rigorosamente as instruções do usuário e entregue uma resposta final clara, objetiva e bem formatada em Markdown.',
    'Nunca imprima segredos, senhas, tokens ou chaves privadas na resposta ou em arquivos gerados.',
  ];

  if (enableTools) {
    base.push(
      `Você tem acesso a ferramentas locais (run_shell, read_file, write_file, edit_file, list_files) executadas no diretório de trabalho "${workingDir}".`,
      'Todas as credenciais, repositórios, anexos de entrada e variáveis $TRG_* ($TRG_RUN_DIR, $TRG_ATTACHMENTS_DIR, $TRG_ARTIFACTS_DIR, $TRG_SKIP_NOTIFY_FILE, $TRG_SSH_CONFIG, $PGSERVICEFILE, $TRG_PG_DATABASES_JSON, etc.) já estão carregadas no ambiente de run_shell.',
      'A ferramenta read_file suporta arquivos de texto, código, CSV, JSON, PDFs (multimodal nativo ou texto extraído), planilhas Excel (.xlsx), documentos Word (.docx) e imagens (.png, .jpg, .webp).',
      'Use as ferramentas sempre que precisar ler anexos em $TRG_ATTACHMENTS_DIR, coletar dados, executar comandos, inspecionar repositórios, gravar artefatos em $TRG_ARTIFACTS_DIR ou criar $TRG_SKIP_NOTIFY_FILE.',
    );
  }

  return base.join('\n');
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    const anyErr = err as Error & { statusCode?: number; responseBody?: string };
    if (anyErr.statusCode) {
      return `HTTP ${anyErr.statusCode}: ${err.message}`;
    }
    return err.message;
  }
  return String(err);
}

export async function runApiAgent(params: RunApiAgentParams): Promise<AiExecutionResult> {
  const { model, providerLabel, req, providerOptions, maxOutputTokens } = params;
  const settings = (req.settings || {}) as Record<string, unknown>;
  const enableTools = settings.enableTools !== false;
  const rawMaxTurns = Number(settings.maxTurns);
  const maxTurns =
    Number.isFinite(rawMaxTurns) && rawMaxTurns >= 1
      ? Math.min(100, Math.floor(rawMaxTurns))
      : DEFAULT_MAX_TURNS;
  const rawMaxRetries = Number(settings.maxRetries);
  const maxRetries =
    settings.maxRetries !== undefined && Number.isFinite(rawMaxRetries) && rawMaxRetries >= 0
      ? Math.min(5, Math.floor(rawMaxRetries))
      : 3;

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(new Error('EXECUTION_CANCELED'));
  };
  if (req.abortSignal) {
    if (req.abortSignal.aborted) {
      return {
        status: 'CANCELED',
        responseText: 'Execução cancelada pelo usuário.',
        exitCode: -1,
      };
    }
    req.abortSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutMs = Math.max(10, req.timeoutSec || 300) * 1000;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('EXECUTION_TIMEOUT'));
  }, timeoutMs);

  const tools = enableTools
    ? createLocalAgentTools({
        workingDir: req.workingDir,
        env: req.env,
        providerLabel,
        modelSlug: req.model,
        abortSignal: controller.signal,
        defaultCommandTimeoutSec: Math.min(120, Math.max(15, Math.floor((req.timeoutSec || 300) / 2))),
        onLogLine: req.onLogLine,
        onSpawn: req.onSpawn,
      })
    : undefined;

  let stepCounter = 0;

  try {
    req.onLogLine(
      `[${providerLabel}] Iniciando execução via API (ferramentas: ${enableTools ? 'ativas' : 'desativadas'}, maxTurns: ${maxTurns})...`,
    );

    const shouldInjectNoToolsAttachments =
      !enableTools && Array.isArray(req.attachments) && req.attachments.length > 0;
    const promptInput = shouldInjectNoToolsAttachments
      ? {
          messages: [
            {
              role: 'user' as const,
              content: await buildNoToolsMultimodalUserContent({
                prompt: req.prompt,
                attachments: req.attachments!,
                providerLabel,
                modelSlug: req.model,
                onLogLine: req.onLogLine,
              }),
            },
          ],
        }
      : { prompt: req.prompt };

    const result = await generateText({
      model,
      system: buildSystemPrompt(req.workingDir, enableTools),
      ...promptInput,
      ...(tools ? { tools, stopWhen: stepCountIs(maxTurns) } : {}),
      ...(maxOutputTokens ? { maxOutputTokens } : {}),
      ...(providerOptions ? { providerOptions } : {}),
      maxRetries,
      abortSignal: controller.signal,
      onStepFinish: (step) => {
        stepCounter += 1;
        const toolCount = step.toolCalls?.length ?? 0;
        const finishReason = step.finishReason;
        const reasonTag =
          finishReason && finishReason !== 'stop' && finishReason !== 'tool-calls'
            ? ` [finishReason: ${finishReason}]`
            : '';

        if (toolCount > 0) {
          const names = step.toolCalls.map((tc) => tc.toolName).join(', ');
          const failedCount = (step.toolResults || []).filter((tr) => {
            const out = (tr as { output?: unknown; result?: unknown }).output ??
              (tr as { result?: unknown }).result;
            if (!out || typeof out !== 'object') return false;
            const rec = out as Record<string, unknown>;
            if (rec.ok === false || rec.timedOut === true || rec.aborted === true) return true;
            if (typeof rec.exitCode === 'number' && rec.exitCode !== 0) return true;
            return false;
          }).length;
          const failTag = failedCount > 0 ? ` — ${failedCount} com erro` : '';
          req.onLogLine(
            `[${providerLabel}] Turno ${stepCounter}: ${toolCount} chamada(s) de ferramenta (${names})${failTag}${reasonTag}.`,
          );
        } else {
          req.onLogLine(
            `[${providerLabel}] Turno ${stepCounter}: resposta final concluída${reasonTag}.`,
          );
        }
      },
    });

    const totalSteps = result.steps?.length ?? stepCounter;
    const lastStep = result.steps?.[result.steps.length - 1];
    if (enableTools && totalSteps >= maxTurns && (lastStep?.toolCalls?.length ?? 0) > 0) {
      req.onLogLine(
        `[${providerLabel}] Aviso: limite de maxTurns (${maxTurns}) atingido com chamadas de ferramenta pendentes.`,
      );
    }

    const usage = result.totalUsage || result.usage;
    const tokenUsage: Record<string, unknown> | undefined = usage
      ? {
          inputTokens: usage.inputTokens ?? 0,
          outputTokens: usage.outputTokens ?? 0,
          totalTokens: usage.totalTokens ?? (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
          ...(usage.inputTokenDetails?.cacheReadTokens
            ? { cachedInputTokens: usage.inputTokenDetails.cacheReadTokens }
            : {}),
          ...(usage.outputTokenDetails?.reasoningTokens
            ? { reasoningTokens: usage.outputTokenDetails.reasoningTokens }
            : {}),
          steps: totalSteps,
        }
      : undefined;

    if (usage) {
      const parts = [
        `${totalSteps} turno(s)`,
        `in: ${usage.inputTokens ?? 0}`,
        ...(usage.inputTokenDetails?.cacheReadTokens
          ? [`cache: ${usage.inputTokenDetails.cacheReadTokens}`]
          : []),
        `out: ${usage.outputTokens ?? 0}`,
        ...(usage.outputTokenDetails?.reasoningTokens
          ? [`reasoning: ${usage.outputTokenDetails.reasoningTokens}`]
          : []),
      ];
      req.onLogLine(`[${providerLabel}] Resumo: ${parts.join(' · ')}.`);
    }

    return {
      status: 'SUCCESS',
      responseText: (result.text || '').trim() || '(Resposta vazia retornada pela API)',
      tokenUsage,
      exitCode: 0,
    };
  } catch (err) {
    if (req.abortSignal?.aborted) {
      req.onLogLine(`[${providerLabel}] Execução cancelada.`);
      return {
        status: 'CANCELED',
        responseText: 'Execução cancelada pelo usuário.',
        exitCode: -1,
      };
    }
    if (timedOut) {
      req.onLogLine(`[${providerLabel}] Tempo limite (${req.timeoutSec}s) excedido.`);
      return {
        status: 'TIMEOUT',
        responseText: `Timeout: tempo limite de ${req.timeoutSec}s excedido aguardando resposta da API (${providerLabel}). Isso indica lentidão ou fila no modelo/provedor, e não necessariamente um erro na chave de API.`,
        exitCode: -1,
      };
    }

    const msg = extractErrorMessage(err);
    req.onLogLine(`[${providerLabel}:erro] ${msg}`);
    return {
      status: 'ERROR',
      responseText: `Erro na execução via API (${providerLabel}): ${msg}`,
      exitCode: -1,
    };
  } finally {
    clearTimeout(timer);
    if (req.abortSignal) {
      req.abortSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
