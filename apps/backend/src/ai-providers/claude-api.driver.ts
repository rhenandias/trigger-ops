import { createAnthropic } from '@ai-sdk/anthropic';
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

const CLAUDE_EFFORTS: AiModelEffortInfo[] = [
  { effort: 'low', description: 'Raciocínio leve (2k tokens)' },
  { effort: 'medium', description: 'Equilibrado (8k tokens)' },
  { effort: 'high', description: 'Aprofundado (16k tokens)' },
  { effort: 'xhigh', description: 'Muito alto (24k tokens)' },
  { effort: 'max', description: 'Máximo (32k tokens)' },
];

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'claude-sonnet-4-5',
    displayName: 'Claude Sonnet 4.5',
    description: 'Equilíbrio ideal entre qualidade de código, raciocínio e custo.',
    defaultEffort: 'medium',
    supportedEfforts: CLAUDE_EFFORTS,
  },
  {
    slug: 'claude-opus-4-1',
    displayName: 'Claude Opus 4.1',
    description: 'Máxima capacidade para análises profundas e tarefas complexas.',
    defaultEffort: 'high',
    supportedEfforts: CLAUDE_EFFORTS,
  },
  {
    slug: 'claude-haiku-4-5',
    displayName: 'Claude Haiku 4.5',
    description: 'Rápido e econômico para automações frequentes.',
    defaultEffort: 'low',
    supportedEfforts: CLAUDE_EFFORTS,
  },
];

interface AnthropicModelListItem {
  id?: string;
  display_name?: string;
  created_at?: string;
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

function supportsExtendedThinking(modelSlug: string): boolean {
  const lower = modelSlug.toLowerCase();
  return /claude-(3-7|sonnet-4|opus-4|haiku-4|4)/.test(lower);
}

function buildClaudeOptions(modelSlug: string, effort?: string): {
  providerOptions?: Record<string, Record<string, any>>;
  maxOutputTokens: number;
} {
  if (!supportsExtendedThinking(modelSlug)) {
    return { maxOutputTokens: 8192 };
  }

  const normalized = (effort || 'medium').toLowerCase();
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
    const url = `${baseUrl}/models?limit=100`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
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

    const data = (await res.json()) as { data?: AnthropicModelListItem[] };
    return { ok: true, status: res.status, models: data.data || [] };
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
        .map((m): AiModelInfo => {
          const slug = m.id!;
          const thinking = supportsExtendedThinking(slug);
          return {
            slug,
            displayName: m.display_name?.trim() || slug,
            ...(thinking ? { defaultEffort: 'medium', supportedEfforts: CLAUDE_EFFORTS } : {}),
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
