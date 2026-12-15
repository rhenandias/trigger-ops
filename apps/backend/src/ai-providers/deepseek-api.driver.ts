import { createDeepSeek } from '@ai-sdk/deepseek';
import { Injectable } from '@nestjs/common';
import {
  AiExecutionRequest,
  AiExecutionResult,
  AiModelInfo,
  AiProviderRuntimeConfig,
  AiProviderStatus,
  IAiProviderDriver,
} from './ai-provider.interface';
import { runApiAgent } from './api-runtime/api-agent.runner';

const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';

const MODEL_DESCRIPTIONS: Record<string, { displayName: string; description: string }> = {
  'deepseek-chat': {
    displayName: 'DeepSeek Chat (V3)',
    description: 'Modelo principal de uso geral com suporte a chamadas de ferramentas e cache de contexto.',
  },
  'deepseek-reasoner': {
    displayName: 'DeepSeek Reasoner (R1)',
    description: 'Modelo de raciocínio avançado com cadeia de pensamento (CoT) para tarefas complexas.',
  },
};

const FALLBACK_MODELS: AiModelInfo[] = [
  {
    slug: 'deepseek-chat',
    displayName: MODEL_DESCRIPTIONS['deepseek-chat'].displayName,
    description: MODEL_DESCRIPTIONS['deepseek-chat'].description,
  },
  {
    slug: 'deepseek-reasoner',
    displayName: MODEL_DESCRIPTIONS['deepseek-reasoner'].displayName,
    description: MODEL_DESCRIPTIONS['deepseek-reasoner'].description,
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
          return {
            slug,
            displayName: known?.displayName || slug,
            ...(known?.description ? { description: known.description } : {}),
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
    const baseURL = req.config?.baseUrl?.trim() || undefined;

    const deepseek = createDeepSeek({
      apiKey,
      ...(baseURL ? { baseURL } : {}),
    });

    return runApiAgent({
      model: deepseek(modelSlug),
      providerLabel: 'deepseek-api',
      req,
    });
  }
}
