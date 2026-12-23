import {
  FolderGit2,
  GripVertical,
  KeyRound,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Terminal,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import {
  getCredentialEnvKeys,
  type AttachmentItem,
  type CodeRepositoryItem,
  type CredentialItem,
  type ExecutionMode,
  type NotificationChannelItem,
  type RepositoryAccessMode,
  type RepositoryPermission,
} from '@/lib/api'

export interface LinkedRepositoryResource {
  repository: CodeRepositoryItem
  permission: RepositoryPermission
}

interface PromptContextPanelProps {
  mode: ExecutionMode
  linkedCredentials: CredentialItem[]
  linkedChannels: NotificationChannelItem[]
  linkedRepositories: LinkedRepositoryResource[]
  linkedAttachments?: AttachmentItem[]
  repositoryAccessMode: RepositoryAccessMode
  onInsertToken: (token: string) => void
  onGoToResources: () => void
  onGoToAttachments?: () => void
  onCollapse?: () => void
  disabled?: boolean
}

export function PromptContextToggleButton({
  open,
  onToggle,
  count = 0,
  className,
}: {
  open: boolean
  onToggle: () => void
  count?: number
  className?: string
}) {
  if (open) return null

  const label = 'Exibir recursos disponíveis para inserir no cursor'

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={false}
            aria-label={label}
            onClick={onToggle}
            className={cn('h-7 gap-1.5 px-2.5 text-xs', className)}
          />
        }
      >
        <PanelRightOpen
          className="size-3.5 text-sky-600 dark:text-sky-400"
          aria-hidden="true"
        />
        <span>Recursos</span>
        {count > 0 && (
          <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[10px]">
            {count}
          </Badge>
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function getCredentialToken(cred: CredentialItem, mode: ExecutionMode): string {
  if (mode === 'SCRIPT_ONLY') {
    if (cred.type === 'SSH') return `ssh -F "$TRG_SSH_CONFIG" ${cred.slug} "hostname"`
    if (cred.type === 'POSTGRESQL') return `psql "service=${cred.slug}" -X -c "SELECT now();"`
    if (cred.type === 'AWS_CLI') return '$AWS_DEFAULT_REGION'
    if (cred.type === 'GITHUB_CLI') return '$GH_TOKEN'
    if (cred.type === 'SUPABASE_CLI') return '$SUPABASE_PROJECT_REF'
    if (cred.type === 'UPTIME_KUMA') return '$UPTIME_KUMA_URL'
    if (cred.type === 'PORTAINER') return '$PORTAINER_URL'
    if (cred.type === 'N8N') return '$N8N_URL'
    if (cred.type === 'DATADOG') return '$DD_API_URL'
    if (cred.type === 'GRAFANA') return '$GRAFANA_URL'
    if (cred.type === 'CUSTOM_ENV') {
      const envKeys = getCredentialEnvKeys(cred)
      if (envKeys.length > 0) return `$${envKeys[0]}`
    }
    return `$TRG_RUN_DIR`
  }
  return `{{cred.${cred.slug}}}`
}

function getRepositoryToken(repo: CodeRepositoryItem, mode: ExecutionMode): string {
  if (mode === 'SCRIPT_ONLY') {
    const envKey = `TRG_REPO_${repo.slug.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}_DIR`
    return `"$${envKey}"`
  }
  return `{{repo.${repo.slug}}}`
}

const BASH_SYSTEM_VARS = [
  { label: 'Config SSH', token: '"$TRG_SSH_CONFIG"', hint: 'Arquivo ssh_config efêmero' },
  { label: 'Hosts SSH (JSON)', token: '"$TRG_SSH_HOSTS_JSON"', hint: 'Lista JSON de hosts SSH' },
  { label: 'Services Postgres', token: '"$PGSERVICEFILE"', hint: 'Arquivo pg_service.conf efêmero' },
  { label: 'Bancos Postgres (JSON)', token: '"$TRG_PG_DATABASES_JSON"', hint: 'Lista JSON de bancos PostgreSQL' },
  { label: 'Repositórios (JSON)', token: '"$TRG_REPOS_JSON"', hint: 'Lista JSON de repositórios vinculados' },
  { label: 'Diretório de anexos', token: '"$TRG_ATTACHMENTS_DIR"', hint: 'Pasta com os anexos de entrada' },
  { label: 'Anexos (JSON)', token: '"$TRG_ATTACHMENTS_JSON"', hint: 'Catálogo JSON dos anexos de entrada' },
  { label: 'Diretório da execução', token: '"$TRG_RUN_DIR"', hint: 'Workspace temporário isolado' },
  { label: 'Suprimir notificações', token: '"$TRG_SKIP_NOTIFY_FILE"', hint: 'Crie este arquivo para não notificar canais' },
  { label: 'Slug da Automação', token: '"$TRG_AUTOMATION_SLUG"', hint: 'Identificador desta automação' },
]

export function PromptContextPanel({
  mode,
  linkedCredentials,
  linkedChannels,
  linkedRepositories,
  linkedAttachments = [],
  repositoryAccessMode,
  onInsertToken,
  onGoToResources,
  onGoToAttachments,
  onCollapse,
  disabled = false,
}: PromptContextPanelProps) {
  const handleDragStart = (e: React.DragEvent, token: string) => {
    e.dataTransfer.setData('text/plain', token)
    e.dataTransfer.effectAllowed = 'copy'
  }

  return (
    <aside className="flex max-h-[430px] flex-col rounded-lg border bg-muted/25 p-3">
      <div className="flex shrink-0 items-start justify-between gap-2 pb-2.5">
        <div className="min-w-0">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Recursos disponíveis
          </h4>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            Arraste para o editor ou clique para inserir no cursor.
          </p>
        </div>
        {onCollapse && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={onCollapse}
                  aria-label="Ocultar painel de recursos disponíveis"
                  className="-mt-0.5 -mr-1 shrink-0 text-muted-foreground hover:text-foreground"
                />
              }
            >
              <PanelRightClose className="size-4" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>Ocultar painel</TooltipContent>
          </Tooltip>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {/* Credenciais vinculadas */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <KeyRound className="size-3.5 text-amber-600 dark:text-amber-400" />
              Credenciais vinculadas
            </span>
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
              {linkedCredentials.length}
            </Badge>
          </div>

          {linkedCredentials.length === 0 ? (
            <div className="rounded-md border border-dashed bg-background/60 p-2.5 text-center">
              <p className="text-[11px] text-muted-foreground">
                Nenhuma credencial vinculada ainda.
              </p>
              {!disabled && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="mt-1 h-auto p-0 text-xs"
                  onClick={onGoToResources}
                >
                  Vincular em Recursos →
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {linkedCredentials.map((cred) => {
                const token = getCredentialToken(cred, mode)
                const envKeys = getCredentialEnvKeys(cred)

                if (cred.type === 'CUSTOM_ENV' && envKeys.length > 0) {
                  return (
                    <div
                      key={cred.id}
                      className="space-y-1.5 rounded-md border bg-background px-2 py-1.5"
                    >
                      <button
                        type="button"
                        draggable={!disabled}
                        disabled={disabled}
                        onDragStart={(e) => handleDragStart(e, token)}
                        onClick={() => onInsertToken(token)}
                        title={`Arraste ou clique para inserir ${token}`}
                        className="group flex w-full cursor-grab items-start gap-1.5 text-left transition-colors hover:text-primary active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-medium">{cred.name}</span>
                            <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
                              {cred.type}
                            </Badge>
                          </div>
                          {mode !== 'SCRIPT_ONLY' && (
                            <code className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                              {token}
                            </code>
                          )}
                        </div>
                      </button>

                      <div className="flex flex-wrap gap-1 pl-5">
                        {envKeys.map((envKey) => {
                          const varToken = `$${envKey}`
                          return (
                            <button
                              key={envKey}
                              type="button"
                              draggable={!disabled}
                              disabled={disabled}
                              onDragStart={(e) => handleDragStart(e, varToken)}
                              onClick={() => onInsertToken(varToken)}
                              title={`Inserir variável ${varToken}`}
                              className="inline-flex cursor-grab items-center rounded border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-foreground transition-colors hover:border-primary/50 hover:bg-accent active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {varToken}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                }

                return (
                  <button
                    key={cred.id}
                    type="button"
                    draggable={!disabled}
                    disabled={disabled}
                    onDragStart={(e) => handleDragStart(e, token)}
                    onClick={() => onInsertToken(token)}
                    title={`Arraste ou clique para inserir ${token}`}
                    className="group flex w-full cursor-grab items-start gap-1.5 rounded-md border bg-background px-2 py-1.5 text-left transition-colors hover:border-primary/50 hover:bg-accent/50 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-medium">{cred.name}</span>
                        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
                          {cred.type}
                        </Badge>
                      </div>
                      <code className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                        {token}
                      </code>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Repositórios de código vinculados */}
        <div className="space-y-1.5 border-t pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <FolderGit2 className="size-3.5 text-orange-600 dark:text-orange-400" />
              Repositórios de código
            </span>
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
              {repositoryAccessMode === 'ALL' ? `Todos (${linkedRepositories.length})` : linkedRepositories.length}
            </Badge>
          </div>

          {repositoryAccessMode === 'NONE' || linkedRepositories.length === 0 ? (
            <div className="rounded-md border border-dashed bg-background/60 p-2.5 text-center">
              <p className="text-[11px] text-muted-foreground">
                {repositoryAccessMode === 'ALL'
                  ? 'Modo "Todos" ativo, mas nenhum repositório foi baixado ainda.'
                  : 'Nenhum repositório vinculado a esta automação.'}
              </p>
              {!disabled && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="mt-1 h-auto p-0 text-xs"
                  onClick={onGoToResources}
                >
                  Vincular em Recursos →
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {linkedRepositories.map(({ repository, permission }) => {
                const token = getRepositoryToken(repository, mode)
                return (
                  <button
                    key={repository.id}
                    type="button"
                    draggable={!disabled}
                    disabled={disabled}
                    onDragStart={(e) => handleDragStart(e, token)}
                    onClick={() => onInsertToken(token)}
                    title={`Arraste ou clique para inserir ${token} (${repository.localPath})`}
                    className="group flex w-full cursor-grab items-start gap-1.5 rounded-md border bg-background px-2 py-1.5 text-left transition-colors hover:border-primary/50 hover:bg-accent/50 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-medium">{repository.fullName}</span>
                        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
                          {permission === 'READ_WRITE' ? 'Leitura/Escrita' : 'Leitura'}
                        </Badge>
                      </div>
                      <code className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                        {token}
                      </code>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Anexos de entrada vinculados */}
        <div className="space-y-1.5 border-t pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <Paperclip className="size-3.5 text-indigo-600 dark:text-indigo-400" />
              Anexos de entrada
            </span>
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
              {linkedAttachments.length}
            </Badge>
          </div>

          {linkedAttachments.length === 0 ? (
            <div className="rounded-md border border-dashed bg-background/60 p-2.5 text-center">
              <p className="text-[11px] text-muted-foreground">
                Nenhum arquivo anexado.
              </p>
              {!disabled && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="mt-1 h-auto p-0 text-xs"
                  onClick={onGoToAttachments ?? onGoToResources}
                >
                  Anexar arquivos →
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {linkedAttachments.map((att) => {
                const token =
                  mode === 'SCRIPT_ONLY'
                    ? `"$TRG_ATTACHMENTS_DIR/${att.filename}"`
                    : att.filename
                return (
                  <button
                    key={att.id}
                    type="button"
                    draggable={!disabled}
                    disabled={disabled}
                    onDragStart={(e) => handleDragStart(e, token)}
                    onClick={() => onInsertToken(token)}
                    title={`Arraste ou clique para inserir ${token}`}
                    className="group flex w-full cursor-grab items-start gap-1.5 rounded-md border bg-background px-2 py-1.5 text-left transition-colors hover:border-primary/50 hover:bg-accent/50 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-medium">{att.filename}</span>
                        <Badge variant="outline" className="h-4 shrink-0 px-1 font-mono text-[9px]">
                          {att.extension}
                        </Badge>
                      </div>
                      <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                        {att.mimeType}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Variáveis de ambiente (modo Bash / Híbrido) */}
        {(mode === 'SCRIPT_ONLY' || mode === 'HYBRID_SCRIPT_THEN_AI') && (
          <div className="space-y-1.5 border-t pt-2.5">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <Terminal className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              Variáveis de ambiente
            </span>
            <div className="space-y-1">
              {BASH_SYSTEM_VARS.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  draggable={!disabled}
                  disabled={disabled}
                  onDragStart={(e) => handleDragStart(e, item.token)}
                  onClick={() => onInsertToken(item.token)}
                  title={item.hint}
                  className="group flex w-full cursor-grab items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-left transition-colors hover:border-primary/50 hover:bg-accent/50 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <GripVertical className="size-3 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
                  <div className="min-w-0 flex-1">
                    <code className="block truncate font-mono text-[10px] font-medium">
                      {item.token}
                    </code>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {item.hint}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Canais de notificação vinculados */}
        <div className="space-y-1.5 border-t pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <MessageSquare className="size-3.5 text-sky-600 dark:text-sky-400" />
              Canais de notificação
            </span>
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
              {linkedChannels.length}
            </Badge>
          </div>

          {linkedChannels.length === 0 ? (
            <div className="rounded-md border border-dashed bg-background/60 p-2.5 text-center">
              <p className="text-[11px] text-muted-foreground">
                Nenhum canal vinculado ainda.
              </p>
              {!disabled && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="mt-1 h-auto p-0 text-xs"
                  onClick={onGoToResources}
                >
                  Vincular em Recursos →
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {linkedChannels.map((ch) => {
                const token = `{{channel.${ch.slug}}}`
                return (
                  <button
                    key={ch.id}
                    type="button"
                    draggable={!disabled}
                    disabled={disabled}
                    onDragStart={(e) => handleDragStart(e, token)}
                    onClick={() => onInsertToken(token)}
                    title={`Arraste ou clique para inserir ${token}`}
                    className="group flex w-full cursor-grab items-start gap-1.5 rounded-md border bg-background px-2 py-1.5 text-left transition-colors hover:border-primary/50 hover:bg-accent/50 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 group-hover:text-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-medium">{ch.name}</span>
                        <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
                          {ch.type === 'MS_TEAMS'
                            ? 'Teams'
                            : ch.type === 'SMTP'
                              ? 'SMTP'
                              : 'Webhook'}
                        </Badge>
                      </div>
                      <code className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                        {token}
                      </code>
                    </div>
                  </button>
                )
              })}
              <p className="pt-0.5 text-[10px] leading-snug text-muted-foreground">
                Enviado automaticamente ao fim da execução. Você pode instruir no prompt quando não notificar os canais.
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
