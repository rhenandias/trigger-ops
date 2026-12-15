import type { ReactNode } from 'react'
import { KeyRound } from 'lucide-react'
import claudeAiLogo from '@/assets/integrations/claude-ai.svg'
import deepseekLogo from '@/assets/integrations/deepseek.svg'
import googleGeminiLogo from '@/assets/integrations/google-gemini.svg'
import openaiLightLogo from '@/assets/integrations/openai-light.svg'
import openaiLogo from '@/assets/integrations/openai.svg'
import type { ApiAiProviderDriver } from '@/lib/api'

export interface ApiProviderCatalogMeta {
  driver: ApiAiProviderDriver
  label: string
  shortLabel: string
  category: string
  summary: string
  docsUrl: string
  docsLabel: string
  apiKeyPlaceholder: string
  baseUrlPlaceholder: string
  defaultNameExample: string
  keywords: string[]
  iconBgClass: string
  renderLogo: (className?: string) => ReactNode
}

function ProviderImageLogo({
  src,
  darkSrc,
  className = 'size-6',
}: {
  src: string
  darkSrc?: string
  className?: string
}) {
  if (darkSrc) {
    return (
      <>
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className={`object-contain dark:hidden ${className}`}
        />
        <img
          src={darkSrc}
          alt=""
          aria-hidden="true"
          className={`hidden object-contain dark:block ${className}`}
        />
      </>
    )
  }

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className={`object-contain ${className}`}
    />
  )
}

export const API_PROVIDER_CATALOG_LIST: ApiProviderCatalogMeta[] = [
  {
    driver: 'GEMINI_API',
    label: 'Google Gemini (API)',
    shortLabel: 'Google Gemini',
    category: 'Google AI',
    summary:
      'Conecte modelos Gemini 2.5 Pro, Flash e gerações mais recentes usando uma chave do Google AI Studio, com suporte a ferramentas locais e raciocínio configurável.',
    docsUrl: 'https://aistudio.google.com/apikey',
    docsLabel: 'Obter chave no AI Studio',
    apiKeyPlaceholder: 'AIzaSy...',
    baseUrlPlaceholder: 'https://generativelanguage.googleapis.com/v1beta (opcional)',
    defaultNameExample: 'Gemini — Projeto Principal',
    keywords: ['google', 'gemini', 'ai studio', 'flash', 'pro', 'api'],
    iconBgClass: 'bg-sky-50/70 dark:bg-sky-950/30',
    renderLogo: (className = 'size-6') => (
      <ProviderImageLogo src={googleGeminiLogo} className={className} />
    ),
  },
  {
    driver: 'CLAUDE_API',
    label: 'Anthropic Claude (API)',
    shortLabel: 'Anthropic Claude',
    category: 'Anthropic',
    summary:
      'Conecte modelos Claude Sonnet, Opus e Haiku diretamente pela Messages API da Anthropic, com suporte a extended thinking e execução de ferramentas locais.',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    docsLabel: 'Obter chave na Anthropic',
    apiKeyPlaceholder: 'sk-ant-api03-...',
    baseUrlPlaceholder: 'https://api.anthropic.com/v1 (opcional)',
    defaultNameExample: 'Claude — Projeto Principal',
    keywords: ['anthropic', 'claude', 'sonnet', 'opus', 'haiku', 'api'],
    iconBgClass: 'bg-orange-50/70 dark:bg-orange-950/30',
    renderLogo: (className = 'size-6') => (
      <ProviderImageLogo src={claudeAiLogo} className={className} />
    ),
  },
  {
    driver: 'OPENAI_API',
    label: 'OpenAI (API)',
    shortLabel: 'OpenAI',
    category: 'OpenAI',
    summary:
      'Conecte modelos GPT-5, GPT-4.1 e linha o3/o4 diretamente pela API da OpenAI (ou gateway compatível via Base URL), com suporte a reasoning effort e ferramentas.',
    docsUrl: 'https://platform.openai.com/api-keys',
    docsLabel: 'Obter chave na OpenAI',
    apiKeyPlaceholder: 'sk-proj-...',
    baseUrlPlaceholder: 'https://api.openai.com/v1 (opcional)',
    defaultNameExample: 'OpenAI — Projeto Principal',
    keywords: ['openai', 'gpt', 'gpt-5', 'gpt-4', 'o3', 'chatgpt', 'api'],
    iconBgClass: 'bg-zinc-100 dark:bg-zinc-800/80',
    renderLogo: (className = 'size-6') => (
      <ProviderImageLogo
        src={openaiLogo}
        darkSrc={openaiLightLogo}
        className={className}
      />
    ),
  },
  {
    driver: 'DEEPSEEK_API',
    label: 'DeepSeek (API)',
    shortLabel: 'DeepSeek',
    category: 'DeepSeek',
    summary:
      'Conecte modelos DeepSeek Chat (V3) e DeepSeek Reasoner (R1) diretamente pela API da DeepSeek, com suporte a ferramentas locais, raciocínio e cache de contexto.',
    docsUrl: 'https://platform.deepseek.com/api_keys',
    docsLabel: 'Obter chave na DeepSeek',
    apiKeyPlaceholder: 'sk-...',
    baseUrlPlaceholder: 'https://api.deepseek.com/v1 (opcional)',
    defaultNameExample: 'DeepSeek — Projeto Principal',
    keywords: ['deepseek', 'v3', 'r1', 'reasoner', 'chat', 'api'],
    iconBgClass: 'bg-indigo-50/70 dark:bg-indigo-950/30',
    renderLogo: (className = 'size-6') => (
      <ProviderImageLogo src={deepseekLogo} className={className} />
    ),
  },
]

export const API_PROVIDER_CATALOG_MAP: Record<ApiAiProviderDriver, ApiProviderCatalogMeta> = {
  GEMINI_API: API_PROVIDER_CATALOG_LIST[0],
  CLAUDE_API: API_PROVIDER_CATALOG_LIST[1],
  OPENAI_API: API_PROVIDER_CATALOG_LIST[2],
  DEEPSEEK_API: API_PROVIDER_CATALOG_LIST[3],
}

export function getApiProviderCatalogMeta(driver: string): ApiProviderCatalogMeta | null {
  if (
    driver === 'GEMINI_API' ||
    driver === 'CLAUDE_API' ||
    driver === 'OPENAI_API' ||
    driver === 'DEEPSEEK_API'
  ) {
    return API_PROVIDER_CATALOG_MAP[driver]
  }
  return null
}

export function isApiDriver(driver: string, connectionType?: string): boolean {
  if (connectionType === 'API') return true
  if (connectionType === 'CLI') return false
  return (
    driver === 'GEMINI_API' ||
    driver === 'CLAUDE_API' ||
    driver === 'OPENAI_API' ||
    driver === 'DEEPSEEK_API'
  )
}

function resolveProviderIconMeta(driver: string): ApiProviderCatalogMeta | null {
  const direct = getApiProviderCatalogMeta(driver)
  if (direct) return direct

  switch (driver) {
    case 'AGY_CLI':
      return API_PROVIDER_CATALOG_MAP.GEMINI_API
    case 'CLAUDE_CLI':
      return API_PROVIDER_CATALOG_MAP.CLAUDE_API
    case 'CODEX_CLI':
      return API_PROVIDER_CATALOG_MAP.OPENAI_API
    default:
      return null
  }
}

export function ApiProviderIcon({
  driver,
  className = 'size-5',
  wrapperClassName,
}: {
  driver: string
  className?: string
  wrapperClassName?: string
}) {
  const meta = resolveProviderIconMeta(driver)
  const bgClass = meta?.iconBgClass || 'bg-muted text-foreground'
  const icon = meta ? meta.renderLogo(className) : <KeyRound className={className} aria-hidden="true" />

  if (wrapperClassName) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-border/60 ${bgClass} ${wrapperClassName}`}
      >
        {icon}
      </span>
    )
  }
  return <>{icon}</>
}
