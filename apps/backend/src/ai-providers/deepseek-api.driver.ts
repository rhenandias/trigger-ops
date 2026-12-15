import { createDeepSeek, deepSeekModelCapabilities } from '@ai-sdk/deepseek';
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

const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';

const EFFORT_DESCRIPTIONS: Record<string, string> = {
  low: 'Raciocínio leve e rápido',
  high: 'Raciocínio aprofundado (padrão)',
  max: 'Máximo orçamento de raciocínio',
};

const DEEPSEEK_EFFORTS: AiModelEffortInfo[] = ['low', 'high', 'max'].map((effort) => ({
  effort,
  description: EFFORT_DESCRIPTIONS[effort],
}));

const MODEL_DESCRIPTIONS: Record<string, { displayName: string; description: string }> = {
  'deepseek-v4-pro': {
    displayName: 'DeepSeek V4 Pro',
    description:
      'Modelo principal para raciocínio complexo, lógica multi-etapas e fluxos agênticos com ferramentas.',
  },
  'deepseek-flash': {
    displayName: 'DeepSeek Flash (V4.1)',
    description:
      'Alta velocidade e excelente custo-benefício com contexto de 1M tokens e raciocínio configurável.',
  },
  'deepseek-v4-flash': {
    displayName: 'DeepSeek V4 Flash',
    description: 'Variante V4 Flash otimizada para alto volume e execuções rápidas.',
  },
  'deepseek-v4-flash-vision-exp': {
    displayName: 'DeepSeek V4 Flash Vision (Exp)',
    description: 'Variante experimental do DeepSeek V4 Flash com suporte a visão.',
  },
  'deepseek-chat': {
    displayName: 'DeepSeek Chat (Legado)',
    description: 'Identificador legado (substituído por DeepSeek Flash / V4 Pro).',
  },
  'deepseek-reasoner': {
    displayName: 'DeepSeek Reasoner (Legado)',
    description: 'Identificador legado (substituído por DeepSeek V4 Pro).',
  },
};

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'deepseek-v4-pro',
    displayName: MODEL_DESCRIPTIONS['deepseek-v4-pro'].displayName,
    description: MODEL_DESCRIPTIONS['deepseek-v4-pro'].description,
    defaultEffort: 'high',
    supportedEfforts: DEEPSEEK_EFFORTS,
  },
  {
    slug: 'deepseek-flash',
    displayName: MODEL_DESCRIPTIONS['deepseek-flash'].displayName,
    description: MODEL_DESCRIPTIONS['deepseek-flash'].description,
    defaultEffort: 'high',
    supportedEfforts: DEEPSEEK_EFFORTS,
  },
  {
    slug: 'deepseek-v4-flash',
    displayName: MODEL_DESCRIPTIONS['deepseek-v4-flash'].displayName,
    description: MODEL_DESCRIPTIONS['deepseek-v4-flash'].description,
    defaultEffort: 'low',
    supportedEfforts: DEEPSEEK_EFFORTS,
  },
];

interface DeepSeekModelListItem {
  id?: string;
  owned_by?: string;
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

function getReasoningEfforts(modelSlug: string): string[] {
  const caps = deepSeekModelCapabilities(modelSlug);
  const reasoning = caps?.endpoints?.chat?.capabilities?.reasoning;

  if (reasoning?.support === true) {
    const rawEfforts = Array.isArray(reasoning.efforts) ? reasoning.efforts : [];
    const usable = rawEfforts.filter((e) => e in EFFORT_DESCRIPTIONS);
    return usable.length > 0 ? usable : ['low', 'high', 'max'];
  }

  const lower = modelSlug.toLowerCase();
  if (/^deepseek-(?:flash|v[4-9]|v[1-9]\d+)/.test(lower)) {
    return ['low', 'high', 'max'];
  }
  return [];
}

function buildDeepSeekProviderOptions(modelSlug: string, effort?: string) {
  const supported = getReasoningEfforts(modelSlug);
  if (supported.length === 0) return undefined;

  const normalized = (effort || 'high').toLowerCase();
  const effortMap: Record<string, string> = {
    low: 'low',
    medium: 'high',
    high: 'high',
    xhigh: 'max',
    max: 'max',
  };
  const resolved = effortMap[normalized] || 'high';

  return {
    deepseek: {
      thinking: {
        type: 'enabled',
      },
      reasoningEffort: supported.includes(resolved) ? resolved : supported[0],
    },
  };
}

@Injectable()
export class DeepSeekApiDriver implements IAiProviderDriver {
  private async fetchModelsRaw(config: AiProviderRuntimeConfig): Promise<{
    ok: boolean;
    status: number;
    models: DeepSeekModelListItem[];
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

    const data = (await res.json()) as { data?: DeepSeekModelListItem[] };
    return { ok: true, status: res.status, models: data.data || [] };
  }

  async getStatus(config?: AiProviderRuntimeConfig): Promise<AiProviderStatus> {
    if (!config?.apiKey?.trim()) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: 'Chave de API da DeepSeek não configurada.',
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
          details: `Conectado à API da DeepSeek (${res.models.length} modelos disponíveis).`,
        };
      }
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Falha ao validar chave DeepSeek (HTTP ${res.status}): ${res.errorText || 'Chave inválida.'}`,
      };
    } catch (err) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Erro de conexão com a API da DeepSeek: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async listModelInfos(config?: AiProviderRuntimeConfig): Promise<AiModelInfo[]> {
    if (!config?.apiKey?.trim()) return FALLBACK_MODELS;

    try {
      const res = await this.fetchModelsRaw(config);
      if (!res.ok || res.models.length === 0) return FALLBACK_MODELS;

      const mapped = res.models
        .filter((m) => Boolean(m.id))
        .map((m): AiModelInfo => {
          const slug = m.id!;
          const known = MODEL_DESCRIPTIONS[slug];
          const efforts = getReasoningEfforts(slug);
          return {
            slug,
            displayName: known?.displayName || slug,
            ...(known?.description ? { description: known.description } : {}),
            ...(efforts.length > 0
              ? {
                  defaultEffort: efforts.includes('high') ? 'high' : efforts[0],
                  supportedEfforts: efforts.map((effort) => ({
                    effort,
                    description: EFFORT_DESCRIPTIONS[effort],
                  })),
                }
              : {}),
          };
        });

      return mapped.length > 0 ? mapped : FALLBACK_MODELS;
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
        responseText: 'Chave de API da DeepSeek não configurada neste provedor.',
        exitCode: -1,
      };
    }

    const modelSlug = req.model?.trim() || FALLBACK_MODELS[0].slug;
    const effort = String(req.settings?.effort || 'high');
    const baseURL = req.config?.baseUrl?.trim() || undefined;

    const deepseek = createDeepSeek({
      apiKey,
      ...(baseURL ? { baseURL } : {}),
    });

    return runApiAgent({
      model: deepseek(modelSlug),
      providerLabel: 'deepseek-api',
      req,
      providerOptions: buildDeepSeekProviderOptions(modelSlug, effort),
    });
  }
}
