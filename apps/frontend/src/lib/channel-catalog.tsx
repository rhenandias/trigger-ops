import type { ReactNode } from 'react'
import { Mail, MessageSquare, Webhook } from 'lucide-react'
import microsoftTeamsLogo from '@/assets/integrations/microsoft-teams.svg'
import type { ChannelTypeSchema, NotificationChannelType } from '@/lib/api'

export interface ChannelCatalogMeta {
  type: NotificationChannelType
  category: string
  summary: string
  docsUrl?: string
  docsLabel?: string
  nativeTag?: string
  keywords: string[]
  iconBgClass: string
  renderLogo: (className?: string) => ReactNode
}

export const CHANNEL_CATALOG_MAP: Record<NotificationChannelType, ChannelCatalogMeta> = {
  MS_TEAMS: {
    type: 'MS_TEAMS',
    category: 'Mensageria',
    summary:
      'Envie notificações ricas com Adaptive Cards ou payloads customizados para chats e canais do Microsoft Teams via Power Automate / Fluxos de Trabalho.',
    docsUrl:
      'https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook',
    docsLabel: 'Docs MS Teams',
    keywords: ['teams', 'microsoft', 'power automate', 'workflow', 'adaptive card', 'chat'],
    iconBgClass: 'bg-indigo-50/70 dark:bg-indigo-950/30',
    renderLogo: (className = 'size-6') => (
      <img
        src={microsoftTeamsLogo}
        alt=""
        aria-hidden="true"
        className={`object-contain ${className}`}
      />
    ),
  },
  GENERIC_WEBHOOK: {
    type: 'GENERIC_WEBHOOK',
    category: 'Integração HTTP',
    summary:
      'Dispare requisições HTTP POST com payload JSON estruturado e headers customizados para qualquer API, orquestrador externo, Slack, Discord ou sistema interno.',
    nativeTag: 'HTTP POST',
    keywords: ['webhook', 'http', 'post', 'json', 'api', 'endpoint', 'rest', 'custom'],
    iconBgClass: 'bg-sky-50/70 text-sky-600 dark:bg-sky-950/30 dark:text-sky-400',
    renderLogo: (className = 'size-6') => (
      <Webhook
        className={`text-sky-600 dark:text-sky-400 ${className}`}
        aria-hidden="true"
      />
    ),
  },
  SMTP: {
    type: 'SMTP',
    category: 'E-mail',
    summary:
      'Envie relatórios e alertas diretamente para caixas de entrada via servidor SMTP com suporte a SSL/TLS, STARTTLS, múltiplos destinatários e prefixo de assunto.',
    nativeTag: 'Protocolo SMTP',
    keywords: ['email', 'e-mail', 'smtp', 'correio', 'tls', 'starttls', 'relatorio'],
    iconBgClass: 'bg-amber-50/70 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400',
    renderLogo: (className = 'size-6') => (
      <Mail
        className={`text-amber-600 dark:text-amber-400 ${className}`}
        aria-hidden="true"
      />
    ),
  },
}

export function getChannelCatalogMeta(
  type: NotificationChannelType,
  schema?: ChannelTypeSchema,
): ChannelCatalogMeta {
  const entry = CHANNEL_CATALOG_MAP[type]
  if (entry) return entry

  return {
    type,
    category: 'Notificação',
    summary:
      schema?.description ||
      'Destino configurável para receber relatórios e alertas das execuções.',
    nativeTag: 'Nativo',
    keywords: [type],
    iconBgClass: 'bg-muted text-foreground',
    renderLogo: (className = 'size-5') => (
      <MessageSquare className={className} aria-hidden="true" />
    ),
  }
}

export function ChannelIntegrationIcon({
  type,
  className = 'size-6',
  wrapperClassName,
}: {
  type: NotificationChannelType
  className?: string
  wrapperClassName?: string
}) {
  const meta = getChannelCatalogMeta(type)
  if (wrapperClassName) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-border/60 ${meta.iconBgClass} ${wrapperClassName}`}
      >
        {meta.renderLogo(className)}
      </span>
    )
  }
  return <>{meta.renderLogo(className)}</>
}
