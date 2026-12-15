import { anthropicModelCapabilities, createAnthropic } from '@ai-sdk/anthropic';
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

const DEFAULT_BASE_URL = 'https://api.anthropic.com/v1';
const ANTHROPIC_VERSION = '2023-06-01';
const MAX_MODEL_PAGES = 10;

const EFFORT_DESCRIPTIONS: Record<string, string> = {
  low: 'Raciocínio leve e rápido',
  medium: 'Equilibrado (padrão)',
  high: 'Raciocínio aprofundado',
  xhigh: 'Muito alto para análises complexas',
  max: 'Profundidade máxima disponível',
};

const CLAUDE_FULL_EFFORTS: AiModelEffortInfo[] = ['low', 'medium', 'high', 'xhigh', 'max'].map(
  (effort) => ({ effort, description: EFFORT_DESCRIPTIONS[effort] }),
);

const CLAUDE_46_EFFORTS: AiModelEffortInfo[] = ['low', 'medium', 'high', 'max'].map((effort) => ({
  effort,
  description: EFFORT_DESCRIPTIONS[effort],
}));

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'claude-sonnet-5-5',
    displayName: 'Claude Sonnet 5.5',
    description: 'Equilíbrio ideal entre qualidade de código, raciocínio adaptativo e custo.',
    defaultEffort: 'medium',
    supportedEfforts: CLAUDE_FULL_EFFORTS,
  },
  {
    slug: 'claude-opus-5-5',
    displayName: 'Claude Opus 5.5',
    description: 'Máxima capacidade para análises profundas, arquitetura e tarefas complexas.',
    defaultEffort: 'high',
    supportedEfforts: CLAUDE_FULL_EFFORTS,
  },
  {
    slug: 'claude-haiku-5-5',
    displayName: 'Claude Haiku 5.5',
    description: 'Rápido e econômico para automações frequentes com raciocínio adaptativo.',
    defaultEffort: 'low',
    supportedEfforts: CLAUDE_FULL_EFFORTS,
  },
  {
    slug: 'claude-sonnet-4-6',
    displayName: 'Claude Sonnet 4.6',
    description: 'Geração Claude 4.6 com suporte a raciocínio adaptativo e ferramentas.',
    defaultEffort: 'medium',
    supportedEfforts: CLAUDE_46_EFFORTS,
  },
];

interface AnthropicModelListItem {
  id?: string;
  display_name?: string;
  created_at?: string;
}

interface AnthropicThinkingCapability {
  mode: 'adaptive' | 'budget' | 'none';
  efforts: string[];
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

function getThinkingCapability(modelSlug: string): AnthropicThinkingCapability {
  const caps = anthropicModelCapabilities(modelSlug);
  const reasoning = caps?.endpoints?.messages?.capabilities?.reasoning;

  if (reasoning) {
    if (!reasoning.support) {
      return { mode: 'none', efforts: [] };
    }
    if (reasoning.adaptive) {
      const rawEfforts = Array.isArray(reasoning.efforts) ? reasoning.efforts : [];
      const usable = rawEfforts.filter((e) => e in EFFORT_DESCRIPTIONS);
      return {
        mode: 'adaptive',
        efforts: usable.length > 0 ? usable : ['low', 'medium', 'high', 'xhigh', 'max'],
      };
    }
    if (reasoning.budget) {
      return {
        mode: 'budget',
        efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
      };
    }
  }

  const lower = modelSlug.toLowerCase();
  // Claude 4.6+ e Claude 5+ (e gerações futuras) utilizam Adaptive Thinking
  if (/claude-(?:opus|sonnet|haiku|fable)-(?:[5-9]|[1-9]\d+|4-[6-9])/.test(lower)) {
    return { mode: 'adaptive', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] };
  }
  // Claude 3.7 e 4.0-4.5 utilizam budgetTokens fixo
  if (/claude-(?:3-7|sonnet-4|opus-4|haiku-4|4)/.test(lower)) {
    return { mode: 'budget', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] };
  }
  return { mode: 'none', efforts: [] };
}

function buildClaudeOptions(modelSlug: string, effort?: string): {
  providerOptions?: Record<string, Record<string, any>>;
  maxOutputTokens: number;
} {
  const cap = getThinkingCapability(modelSlug);
  if (cap.mode === 'none') {
    return { maxOutputTokens: 8192 };
  }

  const normalized = (effort || 'medium').toLowerCase();

  if (cap.mode === 'adaptive') {
    let resolved = normalized;
    if (!cap.efforts.includes(resolved)) {
      if (resolved === 'xhigh' && cap.efforts.includes('high')) {
        resolved = 'high';
      } else if (resolved === 'max' && cap.efforts.includes('high')) {
        resolved = 'high';
      } else if (cap.efforts.includes('medium')) {
        resolved = 'medium';
      } else {
        resolved = cap.efforts[0] || 'medium';
      }
    }

    return {
      providerOptions: {
        anthropic: {
          thinking: {
            type: 'adaptive',
          },
          effort: resolved,
        },
      },
      maxOutputTokens: 16384,
    };
  }

  const budgetMap: Record<string, number> = {
    low: 2048,
    medium: 8192,
    high: 16384,
    xhigh: 24576,
    max: 32768,
  };
  const budgetTokens = budgetMap[normalized] ?? 8192;

  return {
    providerOptions: {
      anthropic: {
        thinking: {
          type: 'enabled',
          budgetTokens,
        },
      },
    },
    maxOutputTokens: budgetTokens + 8192,
  };
}

@Injectable()
export class ClaudeApiDriver implements IAiProviderDriver {
  private async fetchModelsRaw(config: AiProviderRuntimeConfig): Promise<{
    ok: boolean;
    status: number;
    models: AnthropicModelListItem[];
    errorText?: string;
  }> {
    const apiKey = config.apiKey?.trim();
    if (!apiKey) {
      return { ok: false, status: 0, models: [], errorText: 'Chave de API não configurada.' };
    }
    const baseUrl = normalizeBaseUrl(config.baseUrl);
    const allModels: AnthropicModelListItem[] = [];
    let afterId: string | undefined;
    let lastStatus = 200;

    for (let page = 0; page < MAX_MODEL_PAGES; page += 1) {
      const params = new URLSearchParams({ limit: '1000' });
      if (afterId) params.set('after_id', afterId);
      const url = `${baseUrl}/models?${params.toString()}`;

      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15_000),
      });

      lastStatus = res.status;
      if (!res.ok) {
        if (allModels.length > 0) break;
        const body = await res.text().catch(() => '');
        return {
          ok: false,
          status: res.status,
          models: [],
          errorText: body.slice(0, 300) || `HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as {
        data?: AnthropicModelListItem[];
        has_more?: boolean;
        last_id?: string;
      };
      const items = data.data || [];
      allModels.push(...items);

      if (!data.has_more || !data.last_id || items.length === 0) {
        break;
      }
      afterId = data.last_id;
    }

    return { ok: true, status: lastStatus, models: allModels };
  }

  async getStatus(config?: AiProviderRuntimeConfig): Promise<AiProviderStatus> {
    if (!config?.apiKey?.trim()) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: 'Chave de API da Anthropic não configurada.',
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
          details: `Conectado à API da Anthropic (${res.models.length} modelos disponíveis).`,
        };
      }
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Falha ao validar chave Anthropic (HTTP ${res.status}): ${res.errorText || 'Chave inválida.'}`,
      };
    } catch (err) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Erro de conexão com a API da Anthropic: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async listModelInfos(config?: AiProviderRuntimeConfig): Promise<AiModelInfo[]> {
    if (!config?.apiKey?.trim()) return FALLBACK_MODELS;

    try {
      const res = await this.fetchModelsRaw(config);
      if (!res.ok || res.models.length === 0) return FALLBACK_MODELS;

      const filtered = res.models
        .filter((m) => Boolean(m.id && m.id.startsWith('claude-')))
        .sort((a, b) => {
          const timeA = a.created_at ? Date.parse(a.created_at) : 0;
          const timeB = b.created_at ? Date.parse(b.created_at) : 0;
          if (timeB !== timeA) return timeB - timeA;
          return (b.id || '').localeCompare(a.id || '', undefined, { numeric: true });
        })
        .map((m): AiModelInfo => {
          const slug = m.id!;
          const cap = getThinkingCapability(slug);
          return {
            slug,
            displayName: m.display_name?.trim() || slug,
            ...(cap.mode !== 'none'
              ? {
                  defaultEffort: cap.efforts.includes('medium') ? 'medium' : cap.efforts[0],
                  supportedEfforts: cap.efforts.map((effort) => ({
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
        responseText: 'Chave de API da Anthropic não configurada neste provedor.',
        exitCode: -1,
      };
    }

    const modelSlug = req.model?.trim() || FALLBACK_MODELS[0].slug;
    const effort = String(req.settings?.effort || 'medium');
    const baseURL = req.config?.baseUrl?.trim() || undefined;

    const anthropic = createAnthropic({
      apiKey,
      ...(baseURL ? { baseURL } : {}),
    });

    const { providerOptions, maxOutputTokens } = buildClaudeOptions(modelSlug, effort);

    return runApiAgent({
      model: anthropic(modelSlug),
      providerLabel: 'claude-api',
      req,
      providerOptions,
      maxOutputTokens,
    });
  }
}
