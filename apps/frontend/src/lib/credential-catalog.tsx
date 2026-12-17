import type { ReactNode } from 'react'
import { KeyRound } from 'lucide-react'
import awsDarkLogo from '@/assets/integrations/aws-dark.svg'
import awsLogo from '@/assets/integrations/aws.svg'
import datadogLogo from '@/assets/integrations/datadog.svg'
import githubLightLogo from '@/assets/integrations/github-light.svg'
import githubLogo from '@/assets/integrations/github.svg'
import grafanaLogo from '@/assets/integrations/grafana.svg'
import n8nLogo from '@/assets/integrations/n8n.svg'
import portainerLogo from '@/assets/integrations/portainer.svg'
import postgresqlLogo from '@/assets/integrations/postgresql.svg'
import supabaseLogo from '@/assets/integrations/supabase.svg'
import uptimeKumaLogo from '@/assets/integrations/uptime-kuma.svg'
import type { CredentialType, CredentialTypeSchema } from '@/lib/api'

export interface CredentialCatalogMeta {
  type: CredentialType
  category: string
  summary: string
  docsUrl?: string
  docsLabel?: string
  keywords: string[]
  iconBgClass: string
  renderLogo: (className?: string) => ReactNode
}

function IntegrationImageLogo({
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

function SshLogo({ className = 'size-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="3.5"
        width="20"
        height="17"
        rx="3"
        fill="#1E293B"
        stroke="#475569"
        strokeWidth="1.2"
      />
      <path
        d="M6.5 9.5L10 12.25L6.5 15"
        stroke="#34D399"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 15H17.5"
        stroke="#34D399"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function CustomEnvLogo({ className = 'size-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2.5"
        y="3.5"
        width="19"
        height="17"
        rx="3.5"
        fill="#4F46E5"
        fillOpacity="0.14"
        stroke="#6366F1"
        strokeWidth="1.4"
      />
      <path
        d="M9 8.2C7.8 8.2 7.5 9 7.5 10.2C7.5 11.1 7.1 11.8 6.3 12C7.1 12.2 7.5 12.9 7.5 13.8C7.5 15 7.8 15.8 9 15.8"
        stroke="#6366F1"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 8.2C16.2 8.2 16.5 9 16.5 10.2C16.5 11.1 16.9 11.8 17.7 12C16.9 12.2 16.5 12.9 16.5 13.8C16.5 15 16.2 15.8 15 15.8"
        stroke="#6366F1"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="1.3" fill="#6366F1" />
    </svg>
  )
}

export const CREDENTIAL_CATALOG_MAP: Record<CredentialType, CredentialCatalogMeta> = {
  SSH: {
    type: 'SSH',
    category: 'Infraestrutura',
    summary:
      'Acesso remoto seguro a servidores Linux, VMs e containers via chave privada ou senha para executar comandos, diagnosticar serviços e coletar logs.',
    docsUrl: 'https://www.openssh.com/manual.html',
    docsLabel: 'Manual OpenSSH',
    keywords: ['linux', 'servidor', 'terminal', 'chave privada', 'pem', 'host', 'remoto'],
    iconBgClass: 'bg-slate-100 text-slate-900 dark:bg-slate-800/80 dark:text-slate-100',
    renderLogo: (className) => <SshLogo className={className} />,
  },
  POSTGRESQL: {
    type: 'POSTGRESQL',
    category: 'Banco de Dados',
    summary:
      'Conexão direta ou via túnel SSH a bancos PostgreSQL (URI completa ou parâmetros separados), com cliente psql pronto para uso e proteção Somente Leitura.',
    docsUrl: 'https://www.postgresql.org/docs/current/app-psql.html',
    docsLabel: 'Docs PostgreSQL',
    keywords: [
      'postgres',
      'postgresql',
      'psql',
      'sql',
      'banco de dados',
      'database',
      'rds',
      'aurora',
      'neon',
      'ssh tunnel',
      'dbeaver',
    ],
    iconBgClass: 'bg-sky-50/80 dark:bg-sky-950/35',
    renderLogo: (className) => (
      <IntegrationImageLogo src={postgresqlLogo} className={className} />
    ),
  },
  AWS_CLI: {
    type: 'AWS_CLI',
    category: 'Cloud & CLI',
    summary:
      'Autenticação IAM para operar serviços da AWS via linha de comando, consultar logs, inspecionar recursos em nuvem e automatizar rotinas operacionais.',
    docsUrl: 'https://docs.aws.amazon.com/cli/latest/userguide/getting-started-quickstart.html',
    docsLabel: 'Guia AWS CLI',
    keywords: ['amazon', 'cloud', 'iam', 's3', 'ec2', 'cloudwatch', 'amplify', 'ecs', 'cli'],
    iconBgClass: 'bg-amber-50/70 dark:bg-amber-950/30',
    renderLogo: (className) => (
      <IntegrationImageLogo src={awsLogo} darkSrc={awsDarkLogo} className={className} />
    ),
  },
  SUPABASE_CLI: {
    type: 'SUPABASE_CLI',
    category: 'Banco de Dados',
    summary:
      'Conexão autenticada a projetos Supabase via CLI para consultar logs, inspecionar banco de dados, funções Edge e diagnosticar ambientes.',
    docsUrl: 'https://supabase.com/docs/guides/local-development/cli/getting-started',
    docsLabel: 'Guia Supabase CLI',
    keywords: ['postgres', 'database', 'banco', 'logs', 'edge functions', 'cli', 'token'],
    iconBgClass: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    renderLogo: (className) => (
      <IntegrationImageLogo src={supabaseLogo} className={className} />
    ),
  },
  GITHUB_CLI: {
    type: 'GITHUB_CLI',
    category: 'Código & CI/CD',
    summary:
      'Acesso autenticado ao GitHub via CLI para consultar repositórios, workflows de CI/CD, Pull Requests, issues e releases em automações.',
    docsUrl: 'https://cli.github.com/manual/',
    docsLabel: 'Manual GitHub CLI',
    keywords: ['git', 'gh', 'actions', 'pull requests', 'repositorios', 'issues', 'ci', 'cd'],
    iconBgClass: 'bg-zinc-100 dark:bg-zinc-800/80',
    renderLogo: (className) => (
      <IntegrationImageLogo src={githubLogo} darkSrc={githubLightLogo} className={className} />
    ),
  },
  UPTIME_KUMA: {
    type: 'UPTIME_KUMA',
    category: 'Monitoramento',
    summary:
      'Integração com sua instância do Uptime Kuma para acompanhar disponibilidade, latência, incidentes ativos e histórico de saúde dos serviços monitorados.',
    docsUrl: 'https://github.com/louislam/uptime-kuma/wiki',
    docsLabel: 'Wiki Uptime Kuma',
    keywords: ['uptime', 'status', 'monitores', 'disponibilidade', 'ping', 'incidentes'],
    iconBgClass: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    renderLogo: (className) => (
      <IntegrationImageLogo src={uptimeKumaLogo} className={className} />
    ),
  },
  PORTAINER: {
    type: 'PORTAINER',
    category: 'Containers',
    summary:
      'Conexão à API do Portainer para inspecionar ambientes de containers, listar stacks, verificar saúde de serviços e coletar logs operacionais.',
    docsUrl: 'https://docs.portainer.io/api/access',
    docsLabel: 'Docs Portainer API',
    keywords: ['docker', 'containers', 'stacks', 'swarm', 'kubernetes', 'api', 'logs'],
    iconBgClass: 'bg-sky-50/70 dark:bg-sky-950/30',
    renderLogo: (className) => (
      <IntegrationImageLogo src={portainerLogo} className={className} />
    ),
  },
  N8N: {
    type: 'N8N',
    category: 'Automação',
    summary:
      'Conexão à API do n8n para consultar workflows, auditar execuções recentes, identificar falhas em fluxos automatizados e validar integrações.',
    docsUrl: 'https://docs.n8n.io/api/',
    docsLabel: 'Docs n8n API',
    keywords: ['workflows', 'automacao', 'fluxos', 'rest api', 'execucoes', 'webhook'],
    iconBgClass: 'bg-rose-50/70 dark:bg-rose-950/30',
    renderLogo: (className) => <IntegrationImageLogo src={n8nLogo} className={className} />,
  },
  DATADOG: {
    type: 'DATADOG',
    category: 'Observabilidade',
    summary:
      'Integração com as APIs do Datadog para consultar logs, métricas, traces, eventos e monitores durante diagnósticos e investigações automatizadas.',
    docsUrl: 'https://docs.datadoghq.com/api/latest/',
    docsLabel: 'Docs Datadog API',
    keywords: ['apm', 'rum', 'logs', 'metricas', 'monitores', 'observabilidade', 'pat'],
    iconBgClass: 'bg-purple-50/70 dark:bg-purple-950/30',
    renderLogo: (className) => (
      <IntegrationImageLogo src={datadogLogo} className={className} />
    ),
  },
  GRAFANA: {
    type: 'GRAFANA',
    category: 'Observabilidade',
    summary:
      'Conexão à API do Grafana para consultar dashboards, alertas e fontes de dados integradas em rotinas de observabilidade e diagnóstico.',
    docsUrl: 'https://grafana.com/docs/grafana/latest/developers/http_api/',
    docsLabel: 'Docs Grafana API',
    keywords: ['dashboards', 'alertas', 'prometheus', 'loki', 'metricas', 'http api'],
    iconBgClass: 'bg-orange-50/70 dark:bg-orange-950/30',
    renderLogo: (className) => (
      <IntegrationImageLogo src={grafanaLogo} className={className} />
    ),
  },
  CUSTOM_ENV: {
    type: 'CUSTOM_ENV',
    category: 'Ambiente',
    summary:
      'Armazene pares CHAVE=VALOR criptografados para injeção como variáveis de ambiente nas execuções, ideal para APIs internas, tokens e scripts customizados.',
    keywords: ['env', 'variaveis', 'ambiente', 'chave', 'valor', 'custom', 'scripts', 'api'],
    iconBgClass: 'bg-indigo-50/70 dark:bg-indigo-950/30',
    renderLogo: (className) => <CustomEnvLogo className={className} />,
  },
}

export function getCredentialCatalogMeta(
  type: CredentialType,
  schema?: CredentialTypeSchema,
): CredentialCatalogMeta {
  const entry = CREDENTIAL_CATALOG_MAP[type]
  if (entry) return entry

  return {
    type,
    category: 'Integração',
    summary:
      schema?.description ||
      'Credencial armazenada de forma criptografada no cofre para uso em automações e scripts.',
    keywords: [type],
    iconBgClass: 'bg-muted text-foreground',
    renderLogo: (className = 'size-5') => (
      <KeyRound className={className} aria-hidden="true" />
    ),
  }
}

export function CredentialIntegrationIcon({
  type,
  className = 'size-6',
  wrapperClassName,
}: {
  type: CredentialType
  className?: string
  wrapperClassName?: string
}) {
  const meta = getCredentialCatalogMeta(type)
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
