import { createOpenAI } from '@ai-sdk/openai';
import { Injectable } from '@nestjs/common';
import {
  AiExecutionRequest,
  AiExecutionResult,
  AiModelEffortInfo,
  AiModelInfo,
  AiProviderRuntimeConfig,
  AiProviderStatus,
  IAiProviderDriver,
} from './ai-provider.interface';
import { runApiAgent } from './api-runtime/api-agent.runner';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

const OPENAI_REASONING_EFFORTS: AiModelEffortInfo[] = [
  { effort: 'low', description: 'Rápido e econômico' },
  { effort: 'medium', description: 'Equilibrado (padrão)' },
  { effort: 'high', description: 'Raciocínio aprofundado' },
  { effort: 'xhigh', description: 'Máximo esforço disponível' },
];

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'gpt-5',
    displayName: 'GPT-5',
    description: 'Modelo principal da OpenAI para raciocínio e automações complexas.',
    defaultEffort: 'medium',
    supportedEfforts: OPENAI_REASONING_EFFORTS,
  },
  {
    slug: 'gpt-5-mini',
    displayName: 'GPT-5 Mini',
    description: 'Rápido e econômico com suporte a raciocínio.',
    defaultEffort: 'medium',
    supportedEfforts: OPENAI_REASONING_EFFORTS,
  },
  {
    slug: 'gpt-4.1',
    displayName: 'GPT-4.1',
    description: 'Alta precisão para seguimento de instruções e ferramentas.',
  },
  {
    slug: 'o3',
    displayName: 'o3',
    description: 'Modelo especializado em raciocínio técnico profundo.',
    defaultEffort: 'medium',
    supportedEfforts: OPENAI_REASONING_EFFORTS,
  },
];

interface OpenAiModelListItem {
  id?: string;
  created?: number;
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

function isReasoningModel(modelSlug: string): boolean {
  const lower = modelSlug.toLowerCase();
  return /^(gpt-5|o1|o3|o4)/.test(lower);
}

function isSupportedChatModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (!/^(gpt-5|gpt-4\.1|gpt-4o|o1|o3|o4)/.test(lower)) return false;
  if (
    /audio|realtime|transcribe|tts|image|search|embedding|moderation|instruct|whisper|dall-e|codex-mini/i.test(
      lower,
    )
  ) {
    return false;
  }
  return true;
}

function buildOpenAiProviderOptions(modelSlug: string, effort?: string) {
  if (!isReasoningModel(modelSlug)) return undefined;

  const normalized = (effort || 'medium').toLowerCase();
  const effortMap: Record<string, string> = {
    low: 'low',
    medium: 'medium',
    high: 'high',
    xhigh: 'high',
    max: 'high',
  };

  return {
    openai: {
      reasoningEffort: effortMap[normalized] || 'medium',
    },
  };
}

@Injectable()
export class OpenAiApiDriver implements IAiProviderDriver {
  private async fetchModelsRaw(config: AiProviderRuntimeConfig): Promise<{
    ok: boolean;
    status: number;
    models: OpenAiModelListItem[];
    errorText?: string;
  }> {
    const apiKey = config.apiKey?.trim();
    if (!apiKey) {
      return { ok: false, status: 0, models: [], errorText: 'Chave de API não configurada.' };
    }
    const baseUrl = normalizeBaseUrl(config.baseUrl);
    const url = `${baseUrl}/models`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        models: [],
        errorText: body.slice(0, 300) || `HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as { data?: OpenAiModelListItem[] };
    return { ok: true, status: res.status, models: data.data || [] };
  }

  async getStatus(config?: AiProviderRuntimeConfig): Promise<AiProviderStatus> {
    if (!config?.apiKey?.trim()) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: 'Chave de API da OpenAI não configurada.',
      };
    }

    try {
      const res = await this.fetchModelsRaw(config);
      if (res.ok) {
        return {
          installed: true,
          authenticated: true,
          binaryPath: null,
          version: 'API',
          details: `Conectado à API da OpenAI (${res.models.length} modelos retornados).`,
        };
      }
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Falha ao validar chave OpenAI (HTTP ${res.status}): ${res.errorText || 'Chave inválida.'}`,
      };
    } catch (err) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Erro de conexão com a API da OpenAI: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async listModelInfos(config?: AiProviderRuntimeConfig): Promise<AiModelInfo[]> {
    if (!config?.apiKey?.trim()) return FALLBACK_MODELS;

    try {
      const res = await this.fetchModelsRaw(config);
      if (!res.ok || res.models.length === 0) return FALLBACK_MODELS;

      const filtered = res.models
        .filter((m) => Boolean(m.id && isSupportedChatModel(m.id)))
        .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
        .map((m): AiModelInfo => {
          const slug = m.id!;
          const reasoning = isReasoningModel(slug);
          return {
            slug,
            displayName: slug,
            ...(reasoning
              ? { defaultEffort: 'medium', supportedEfforts: OPENAI_REASONING_EFFORTS }
              : {}),
          };
        });

      return filtered.length > 0 ? filtered : FALLBACK_MODELS;
    } catch {
      return FALLBACK_MODELS;
    }
  }

  async listModels(config?: AiProviderRuntimeConfig): Promise<string[]> {
    const infos = await this.listModelInfos(config);
    return infos.map((m) => m.slug);
  }

  async execute(req: AiExecutionRequest): Promise<AiExecutionResult> {
    const apiKey = req.config?.apiKey?.trim();
    if (!apiKey) {
      return {
        status: 'ERROR',
        responseText: 'Chave de API da OpenAI não configurada neste provedor.',
        exitCode: -1,
      };
    }

    const modelSlug = req.model?.trim() || FALLBACK_MODELS[0].slug;
    const effort = String(req.settings?.effort || 'medium');
    const baseURL = req.config?.baseUrl?.trim() || undefined;

    const openai = createOpenAI({
      apiKey,
      ...(baseURL ? { baseURL } : {}),
    });

    return runApiAgent({
      model: openai(modelSlug),
      providerLabel: 'openai-api',
      req,
      providerOptions: buildOpenAiProviderOptions(modelSlug, effort),
    });
  }
}
