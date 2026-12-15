import { createOpenAI, openaiModelCapabilities } from '@ai-sdk/openai';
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

const EFFORT_DESCRIPTIONS: Record<string, string> = {
  low: 'Rápido e econômico',
  medium: 'Equilibrado (padrão)',
  high: 'Raciocínio aprofundado',
  xhigh: 'Esforço muito alto para análises complexas',
  max: 'Máximo esforço disponível',
};

const OPENAI_FULL_EFFORTS: AiModelEffortInfo[] = ['low', 'medium', 'high', 'xhigh', 'max'].map(
  (effort) => ({ effort, description: EFFORT_DESCRIPTIONS[effort] }),
);

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'gpt-6.3-astra',
    displayName: 'GPT-6.3 Astra',
    description: 'Modelo flagship da OpenAI para raciocínio avançado, código e agentes complexos.',
    defaultEffort: 'medium',
    supportedEfforts: OPENAI_FULL_EFFORTS,
  },
  {
    slug: 'gpt-6.2-sol',
    displayName: 'GPT-6.2 Sol',
    description: 'Equilíbrio ideal entre inteligência, velocidade e custo para produção.',
    defaultEffort: 'medium',
    supportedEfforts: OPENAI_FULL_EFFORTS,
  },
  {
    slug: 'gpt-6.1-terra',
    displayName: 'GPT-6.1 Terra',
    description: 'Rápido e eficiente para automações e raciocínio cotidiano.',
    defaultEffort: 'medium',
    supportedEfforts: OPENAI_FULL_EFFORTS,
  },
  {
    slug: 'gpt-6-luna',
    displayName: 'GPT-6 Luna',
    description: 'Alta eficiência e baixo custo para tarefas de alto volume.',
    defaultEffort: 'low',
    supportedEfforts: OPENAI_FULL_EFFORTS,
  },
  {
    slug: 'gpt-5.6',
    displayName: 'GPT-5.6',
    description: 'Geração anterior estável com suporte completo a raciocínio e ferramentas.',
    defaultEffort: 'medium',
    supportedEfforts: OPENAI_FULL_EFFORTS,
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

function getModelReasoningEfforts(modelSlug: string): string[] {
  const caps = openaiModelCapabilities(modelSlug);
  const reasoning = caps?.endpoints?.responses?.capabilities?.reasoning;

  if (reasoning?.support === false) return [];
  if (reasoning?.support === true) {
    const rawEfforts = Array.isArray(reasoning.efforts) ? reasoning.efforts : [];
    const usable = rawEfforts.filter((e) => e in EFFORT_DESCRIPTIONS);
    if (usable.length > 0) return usable;
    return ['low', 'medium', 'high'];
  }

  const lower = modelSlug.toLowerCase();
  if (/^gpt-(?:[6-9]|[1-9]\d+|5\.6)/.test(lower)) {
    return ['low', 'medium', 'high', 'xhigh', 'max'];
  }
  if (/^(gpt-5|o[1-9])/.test(lower)) {
    return ['low', 'medium', 'high'];
  }
  return [];
}

function isSupportedChatModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (
    /audio|realtime|transcribe|tts|image|search|embedding|moderation|instruct|whisper|dall-e|codex-mini|live|sora|video/i.test(
      lower,
    )
  ) {
    return false;
  }

  const caps = openaiModelCapabilities(id);
  if (caps?.endpoints?.responses || caps?.endpoints?.chat) {
    return true;
  }

  // Aceita GPT-4.1, GPT-4o, GPT-5+, GPT-6+ (e futuras gerações) e família o1/o3/o4+
  return /^(gpt-(?:[5-9]|[1-9]\d+)|gpt-4\.1|gpt-4o|o[1-9])/.test(lower);
}

function buildOpenAiProviderOptions(modelSlug: string, effort?: string) {
  const supported = getModelReasoningEfforts(modelSlug);
  if (supported.length === 0) return undefined;

  const normalized = (effort || 'medium').toLowerCase();
  let resolved = normalized;

  if (!supported.includes(resolved)) {
    if (resolved === 'max' && supported.includes('xhigh')) {
      resolved = 'xhigh';
    } else if ((resolved === 'max' || resolved === 'xhigh') && supported.includes('high')) {
      resolved = 'high';
    } else if (supported.includes('medium')) {
      resolved = 'medium';
    } else {
      resolved = supported[0];
    }
  }

  return {
    openai: {
      reasoningEffort: resolved,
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
        .sort((a, b) => {
          const createdDiff = (b.created ?? 0) - (a.created ?? 0);
          if (createdDiff !== 0) return createdDiff;
          return (b.id || '').localeCompare(a.id || '', undefined, { numeric: true });
        })
        .map((m): AiModelInfo => {
          const slug = m.id!;
          const efforts = getModelReasoningEfforts(slug);
          return {
            slug,
            displayName: slug,
            ...(efforts.length > 0
              ? {
                  defaultEffort: efforts.includes('medium') ? 'medium' : efforts[0],
                  supportedEfforts: efforts.map((effort) => ({
                    effort,
                    description: EFFORT_DESCRIPTIONS[effort],
                  })),
                }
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
