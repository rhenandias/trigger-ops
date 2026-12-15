import { createGoogleGenerativeAI, googleModelCapabilities } from '@ai-sdk/google';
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
const MAX_MODEL_PAGES = 10;

const EFFORT_DESCRIPTIONS: Record<string, string> = {
  low: 'Rápido e econômico',
  medium: 'Equilibrado (padrão)',
  high: 'Raciocínio aprofundado',
  xhigh: 'Máximo nível/orçamento de raciocínio',
};

const GEMINI_3_EFFORTS: AiModelEffortInfo[] = ['low', 'medium', 'high'].map((effort) => ({
  effort,
  description: EFFORT_DESCRIPTIONS[effort],
}));

const GEMINI_4_EXTENDED_EFFORTS: AiModelEffortInfo[] = ['low', 'medium', 'high', 'xhigh'].map(
  (effort) => ({
    effort,
    description: EFFORT_DESCRIPTIONS[effort],
  }),
);

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'gemini-4-carbon',
    displayName: 'Gemini 4 Carbon',
    description: 'Modelo flagship do Google para raciocínio profundo e tarefas agênticas complexas.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_3_EFFORTS,
  },
  {
    slug: 'gemini-4-argon',
    displayName: 'Gemini 4 Argon',
    description: 'Modelo avançado e eficiente para engenharia de software e fluxos multi-etapas.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_3_EFFORTS,
  },
  {
    slug: 'gemini-4-hydrogen',
    displayName: 'Gemini 4 Hydrogen',
    description: 'Rápido e de alta eficiência para loops de automação e contexto longo.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_4_EXTENDED_EFFORTS,
  },
  {
    slug: 'gemini-4-neon',
    displayName: 'Gemini 4 Neon',
    description: 'Modelo multimodal de raciocínio otimizado para uso geral em escala.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_4_EXTENDED_EFFORTS,
  },
  {
    slug: 'gemini-3.8-flash',
    displayName: 'Gemini 3.8 Flash',
    description: 'Alta velocidade e baixo custo com suporte a raciocínio e ferramentas.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_3_EFFORTS,
  },
  {
    slug: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    description: 'Geração anterior estável para raciocínio complexo e análise técnica.',
    defaultEffort: 'medium',
    supportedEfforts: GEMINI_4_EXTENDED_EFFORTS,
  },
];

interface GeminiModelListItem {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
}

interface GeminiThinkingCapability {
  mode: 'level' | 'budget' | 'none';
  efforts: string[];
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_BASE_URL;
}

function getThinkingCapability(modelSlug: string): GeminiThinkingCapability {
  const lower = modelSlug.toLowerCase();
  const caps = googleModelCapabilities(modelSlug);
  const reasoning = caps?.endpoints?.generateContent?.capabilities?.reasoning;
  const sdkEfforts = Array.isArray(reasoning?.efforts)
    ? reasoning.efforts.filter((e) => e in EFFORT_DESCRIPTIONS)
    : [];

  if (/^gemini-(?:[3-9]|[1-9]\d+)/.test(lower)) {
    return {
      mode: 'level',
      efforts: sdkEfforts.length > 0 ? sdkEfforts : ['low', 'medium', 'high'],
    };
  }
  if (/^gemini-2\.5/.test(lower)) {
    return {
      mode: 'budget',
      efforts: ['low', 'medium', 'high', 'xhigh'],
    };
  }
  return { mode: 'none', efforts: [] };
}

function buildGeminiProviderOptions(modelSlug: string, effort?: string) {
  const cap = getThinkingCapability(modelSlug);
  if (cap.mode === 'none') return undefined;

  const normalized = (effort || 'medium').toLowerCase();
  if (cap.mode === 'level') {
    let resolved = normalized;
    if (!cap.efforts.includes(resolved)) {
      if (resolved === 'max' && cap.efforts.includes('xhigh')) {
        resolved = 'xhigh';
      } else if ((resolved === 'max' || resolved === 'xhigh') && cap.efforts.includes('high')) {
        resolved = 'high';
      } else if (cap.efforts.includes('medium')) {
        resolved = 'medium';
      } else {
        resolved = cap.efforts[0] || 'medium';
      }
    }
    return {
      google: {
        thinkingConfig: {
          thinkingLevel: resolved,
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
    const allModels: GeminiModelListItem[] = [];
    let pageToken: string | undefined;
    let lastStatus = 200;

    for (let page = 0; page < MAX_MODEL_PAGES; page += 1) {
      const params = new URLSearchParams({ pageSize: '100' });
      if (pageToken) params.set('pageToken', pageToken);
      const url = `${baseUrl}/models?${params.toString()}`;

      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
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
        models?: GeminiModelListItem[];
        nextPageToken?: string;
      };
      const items = data.models || [];
      allModels.push(...items);

      if (!data.nextPageToken || items.length === 0) {
        break;
      }
      pageToken = data.nextPageToken;
    }

    return { ok: true, status: lastStatus, models: allModels };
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
            /embedding|imagen|image|nano-banana|veo|lyria|tts|audio|live|aqa|robotics|computer-use|transcribe|translate|decision/i.test(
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
          const cap = getThinkingCapability(slug);
          return {
            slug,
            displayName: m.displayName?.trim() || slug,
            description: m.description?.trim(),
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
        })
        .sort((a, b) => {
          const aIsGemini = a.slug.startsWith('gemini-') ? 1 : 0;
          const bIsGemini = b.slug.startsWith('gemini-') ? 1 : 0;
          if (bIsGemini !== aIsGemini) return bIsGemini - aIsGemini;
          return b.slug.localeCompare(a.slug, undefined, { numeric: true });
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
