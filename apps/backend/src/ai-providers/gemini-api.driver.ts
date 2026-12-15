import { createGoogleGenerativeAI } from '@ai-sdk/google';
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

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

const GEMINI_EFFORTS: AiModelEffortInfo[] = [
  { effort: 'low', description: 'Rápido e econômico' },
  { effort: 'medium', description: 'Equilibrado (padrão)' },
  { effort: 'high', description: 'Raciocínio aprofundado' },
  { effort: 'xhigh', description: 'Máximo orçamento de raciocínio' },
];

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    description: 'Modelo avançado para raciocínio complexo e análise técnica.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_EFFORTS,
  },
  {
    slug: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    description: 'Equilíbrio entre velocidade, custo e raciocínio.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_EFFORTS,
  },
  {
    slug: 'gemini-2.5-flash-lite',
    displayName: 'Gemini 2.5 Flash-Lite',
    description: 'Ultra rápido e econômico para tarefas de alto volume.',
    defaultEffort: 'low',
    supportedEfforts: GEMINI_EFFORTS,
  },
];

interface GeminiModelListItem {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

function supportsThinking(modelSlug: string): 'level' | 'budget' | 'none' {
  const lower = modelSlug.toLowerCase();
  if (/^gemini-[34]/.test(lower)) return 'level';
  if (/^gemini-2\.5/.test(lower)) return 'budget';
  return 'none';
}

function buildGeminiProviderOptions(modelSlug: string, effort?: string) {
  const mode = supportsThinking(modelSlug);
  if (mode === 'none') return undefined;

  const normalized = (effort || 'medium').toLowerCase();
  if (mode === 'level') {
    const levelMap: Record<string, string> = {
      low: 'low',
      medium: 'medium',
      high: 'high',
      xhigh: 'high',
      max: 'high',
    };
    return {
      google: {
        thinkingConfig: {
          thinkingLevel: levelMap[normalized] || 'medium',
        },
      },
    };
  }

  const budgetMap: Record<string, number> = {
    low: 1024,
    medium: 8192,
    high: 16384,
    xhigh: 24576,
    max: 24576,
  };
  return {
    google: {
      thinkingConfig: {
        thinkingBudget: budgetMap[normalized] ?? 8192,
      },
    },
  };
}

@Injectable()
export class GeminiApiDriver implements IAiProviderDriver {
  private async fetchModelsRaw(config: AiProviderRuntimeConfig): Promise<{
    ok: boolean;
    status: number;
    models: GeminiModelListItem[];
    errorText?: string;
  }> {
    const apiKey = config.apiKey?.trim();
    if (!apiKey) {
      return { ok: false, status: 0, models: [], errorText: 'Chave de API não configurada.' };
    }
    const baseUrl = normalizeBaseUrl(config.baseUrl);
    const url = `${baseUrl}/models?pageSize=100`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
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

    const data = (await res.json()) as { models?: GeminiModelListItem[] };
    return { ok: true, status: res.status, models: data.models || [] };
  }

  async getStatus(config?: AiProviderRuntimeConfig): Promise<AiProviderStatus> {
    if (!config?.apiKey?.trim()) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: 'Chave de API do Google Gemini não configurada.',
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
          details: `Conectado à API do Google Gemini (${res.models.length} modelos retornados).`,
        };
      }
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Falha ao validar chave Gemini (HTTP ${res.status}): ${res.errorText || 'Chave inválida.'}`,
      };
    } catch (err) {
      return {
        installed: true,
        authenticated: false,
        binaryPath: null,
        details: `Erro de conexão com a API do Google Gemini: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async listModelInfos(config?: AiProviderRuntimeConfig): Promise<AiModelInfo[]> {
    if (!config?.apiKey?.trim()) return FALLBACK_MODELS;

    try {
      const res = await this.fetchModelsRaw(config);
      if (!res.ok || res.models.length === 0) return FALLBACK_MODELS;

      const filtered = res.models
        .filter((m) => {
          const slug = (m.name || '').replace(/^models\//, '');
          if (!/^(gemini-|gemma-)/.test(slug)) return false;
          if (
            /embedding|imagen|image|nano-banana|veo|tts|audio|live|aqa|robotics|computer-use|transcribe/i.test(
              slug,
            )
          ) {
            return false;
          }
          const methods = m.supportedGenerationMethods || [];
          return methods.includes('generateContent');
        })
        .map((m): AiModelInfo => {
          const slug = (m.name || '').replace(/^models\//, '');
          const thinking = supportsThinking(slug);
          return {
            slug,
            displayName: m.displayName?.trim() || slug,
            description: m.description?.trim(),
            ...(thinking !== 'none'
              ? { defaultEffort: 'medium', supportedEfforts: GEMINI_EFFORTS }
              : {}),
          };
        })
        .sort((a, b) => b.slug.localeCompare(a.slug));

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
        responseText: 'Chave de API do Google Gemini não configurada neste provedor.',
        exitCode: -1,
      };
    }

    const modelSlug = req.model?.trim() || FALLBACK_MODELS[0].slug;
    const effort = String(req.settings?.effort || 'medium');
    const baseURL = req.config?.baseUrl?.trim() || undefined;

    const google = createGoogleGenerativeAI({
      apiKey,
      ...(baseURL ? { baseURL } : {}),
    });

    return runApiAgent({
      model: google(modelSlug),
      providerLabel: 'gemini-api',
      req,
      providerOptions: buildGeminiProviderOptions(modelSlug, effort),
    });
  }
}
