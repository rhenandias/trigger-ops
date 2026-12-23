import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Ban,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  FlaskConical,
  Globe,
  Info,
  Loader2,
  Paperclip,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react'
import { AttachmentsUploader } from '@/components/attachments-uploader'
import { BashScriptEditor } from '@/components/bash-script-editor'
import { LoadingState } from '@/components/loading-state'
import { MarkdownViewer } from '@/components/markdown-viewer'
import {
  PromptContextPanel,
  PromptContextToggleButton,
  type LinkedRepositoryResource,
} from '@/components/prompt-context-panel'
import { toastError, toastSuccess } from '@/components/ui/toast'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/auth-context'
import {
  api,
  getCredentialEnvKeys,
  type AiProviderItem,
  type AttachmentItem,
  type AutomationItem,
  type CodeRepositoryItem,
  type CredentialItem,
  type CredentialType,
  type ExecutionDetail,
  type ExecutionMode,
  type NotificationChannelItem,
  type PlaygroundConfigPayload,
  type RepositoryAccessMode,
  type RepositoryPermission,
} from '@/lib/api'
import { cn } from '@/lib/utils'
import { renderStatusBadge } from '@/pages/executions-page'

const DRAFT_STORAGE_KEY = 'trigger_ops_playground_draft_v1'

const CREDENTIAL_CATEGORY_LABELS: Record<CredentialType, string> = {
  SSH: 'Servidor SSH',
  POSTGRESQL: 'PostgreSQL',
  AWS_CLI: 'AWS CLI',
  SUPABASE_CLI: 'Supabase CLI',
  GITHUB_CLI: 'GitHub CLI',
  UPTIME_KUMA: 'Uptime Kuma',
  PORTAINER: 'Portainer',
  N8N: 'n8n',
  DATADOG: 'Datadog',
  GRAFANA: 'Grafana',
  CUSTOM_ENV: 'Variáveis Customizadas (ENV)',
}

const MODE_LABELS: Record<ExecutionMode, string> = {
  AI_PROMPT: 'Prompt de IA',
  SCRIPT_ONLY: 'Script Bash Puro',
  HYBRID_SCRIPT_THEN_AI: 'Híbrido (Script → IA)',
}

const EFFORT_LABELS: Record<string, string> = {
  default: 'Padrão do provedor',
  low: 'Baixo (low)',
  medium: 'Médio (medium)',
  high: 'Alto (high)',
  xhigh: 'Muito Alto (xhigh)',
  max: 'Máximo (max)',
}

const API_DRIVERS = new Set(['GEMINI_API', 'CLAUDE_API', 'OPENAI_API', 'DEEPSEEK_API'])

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
}

function parseRawLogLines(lines: string[]): {
  readableLogs: string[]
  extractedResponse: string
  hasJsonStreamEvents: boolean
} {
  const readableLogs: string[] = []
  let extractedResponse = ''
  let hasJsonStreamEvents = false
  const seenSteps = new Set<string>()

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue

    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>
        if (
          parsed.event === 'step_update' &&
          parsed.step_update &&
          typeof parsed.step_update === 'object'
        ) {
          hasJsonStreamEvents = true
          const su = parsed.step_update as Record<string, unknown>
          const stepIndex = su.step_index ?? '?'
          const stepType = String(su.step_type || 'step')
          const state = String(su.state || '')

          if (stepType === 'agent_response') {
            if (typeof su.text_delta === 'string') {
              extractedResponse += su.text_delta
            } else if (typeof su.text === 'string' && !extractedResponse) {
              extractedResponse = su.text
            }
            const key = `resp-${stepIndex}`
            if (!seenSteps.has(key)) {
              seenSteps.add(key)
              readableLogs.push('[agy] Redigindo resposta final...')
            }
            continue
          }

          const key = `${stepIndex}-${stepType}-${state}`
          if (!seenSteps.has(key)) {
            seenSteps.add(key)
            const toolName =
              typeof su.tool_name === 'string'
                ? ` (${su.tool_name})`
                : typeof su.name === 'string'
                  ? ` (${su.name})`
                  : ''
            readableLogs.push(
              `[agy] Etapa #${String(stepIndex)}: ${stepType}${toolName}${state ? ` [${state}]` : ''}`,
            )
          }
          continue
        }
      } catch {
        // segue como linha comum
      }
    }

    readableLogs.push(rawLine)
  }

  return {
    readableLogs,
    extractedResponse: extractedResponse.trim(),
    hasJsonStreamEvents,
  }
}

export interface PlaygroundDraftState {
  title: string
  executionMode: ExecutionMode
  scriptContent: string
  promptTemplate: string
  timeoutSec: string
  aiProviderId: string
  aiModel: string
  aiEffort: string
  credentialIds: string[]
  tagFilters: string[]
  channelIds: string[]
  repositoryAccessMode: RepositoryAccessMode
  defaultRepositoryPermission: RepositoryPermission
  repositoryBindings: Record<string, RepositoryPermission>
  attachments: AttachmentItem[]
  artifactsEnabled: boolean
  artifactsPublicByDefault: boolean
  webhookPayloadText: string
  customArgs: Array<{ key: string; value: string }>
}

const DEFAULT_DRAFT: PlaygroundDraftState = {
  title: '',
  executionMode: 'AI_PROMPT',
  scriptContent: '',
  promptTemplate: '',
  timeoutSec: '300',
  aiProviderId: 'none',
  aiModel: 'default',
  aiEffort: 'default',
  credentialIds: [],
  tagFilters: [],
  channelIds: [],
  repositoryAccessMode: 'NONE',
  defaultRepositoryPermission: 'READ_ONLY',
  repositoryBindings: {},
  attachments: [],
  artifactsEnabled: false,
  artifactsPublicByDefault: false,
  webhookPayloadText: '',
  customArgs: [],
}

function loadStoredDraft(): PlaygroundDraftState {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return DEFAULT_DRAFT
    const parsed = JSON.parse(raw) as Partial<PlaygroundDraftState>
    return {
      ...DEFAULT_DRAFT,
      ...parsed,
      credentialIds: Array.isArray(parsed.credentialIds) ? parsed.credentialIds : [],
      tagFilters: Array.isArray(parsed.tagFilters) ? parsed.tagFilters : [],
      channelIds: Array.isArray(parsed.channelIds) ? parsed.channelIds : [],
      repositoryBindings:
        parsed.repositoryBindings && typeof parsed.repositoryBindings === 'object'
          ? parsed.repositoryBindings
          : {},
      attachments: Array.isArray(parsed.attachments)
        ? parsed.attachments.filter((a) => a && a.id && a.storedInContainer !== false)
        : [],
      customArgs: Array.isArray(parsed.customArgs) ? parsed.customArgs : [],
    }
  } catch {
    return DEFAULT_DRAFT
  }
}

function buildDraftFromConfig(
  cfg: PlaygroundConfigPayload,
  inputArgs?: Record<string, unknown>,
  attachments?: AttachmentItem[],
): PlaygroundDraftState {
  const repoBindings: Record<string, RepositoryPermission> = {}
  for (const b of cfg.repositoryBindings ?? []) {
    repoBindings[b.repositoryId] = b.permission ?? 'READ_ONLY'
  }

  let webhookPayloadText = ''
  const customArgs: Array<{ key: string; value: string }> = []
  if (inputArgs && typeof inputArgs === 'object') {
    for (const [k, v] of Object.entries(inputArgs)) {
      if (k === 'webhook') {
        webhookPayloadText =
          typeof v === 'string' ? v : JSON.stringify(v, null, 2)
      } else {
        customArgs.push({
          key: k,
          value: typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''),
        })
      }
    }
  }

  const effort =
    cfg.aiOptions && typeof cfg.aiOptions.effort === 'string'
      ? cfg.aiOptions.effort
      : 'default'

  return {
    title: cfg.title ?? '',
    executionMode: cfg.executionMode ?? 'AI_PROMPT',
    scriptContent: cfg.scriptContent ?? '',
    promptTemplate: cfg.promptTemplate ?? '',
    timeoutSec: String(cfg.timeoutSec ?? 300),
    aiProviderId: cfg.aiProviderId || 'none',
    aiModel: cfg.aiModel || 'default',
    aiEffort: effort,
    credentialIds: cfg.credentialIds ?? [],
    tagFilters: cfg.tagFilters ?? [],
    channelIds: cfg.channelIds ?? [],
    repositoryAccessMode: cfg.repositoryAccessMode ?? 'NONE',
    defaultRepositoryPermission: cfg.defaultRepositoryPermission ?? 'READ_ONLY',
    repositoryBindings: repoBindings,
    attachments: (attachments ?? []).filter((a) => a.storedInContainer !== false),
    artifactsEnabled: Boolean(cfg.artifactsEnabled),
    artifactsPublicByDefault: Boolean(cfg.artifactsEnabled && cfg.artifactsPublicByDefault),
    webhookPayloadText,
    customArgs,
  }
}

function buildDraftFromAutomation(auto: AutomationItem): PlaygroundDraftState {
  return buildDraftFromConfig(
    {
      title: `${auto.name} (Playground)`,
      executionMode: auto.executionMode,
      scriptContent: auto.scriptContent,
      promptTemplate: auto.promptTemplate,
      timeoutSec: auto.timeoutSec,
      aiProviderId: auto.aiProviderId,
      aiModel: auto.aiModel,
      aiOptions: auto.aiOptions,
      credentialIds: auto.credentialIds,
      tagFilters: auto.tagFilters,
      channelIds: auto.channelIds,
      repositoryAccessMode: auto.repositoryAccessMode,
      defaultRepositoryPermission: auto.defaultRepositoryPermission,
      repositoryBindings: auto.repositoryBindings,
      artifactsEnabled: auto.artifactsEnabled,
      artifactsPublicByDefault: auto.artifactsPublicByDefault,
    },
    undefined,
    auto.attachments,
  )
}

export function PlaygroundPage() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const canExecute = user?.role === 'ADMIN' || user?.role === 'OPERATOR'

  // Catálogos carregados do backend
  const [loadingCatalogs, setLoadingCatalogs] = useState(true)
  const [providers, setProviders] = useState<AiProviderItem[]>([])
  const [credentials, setCredentials] = useState<CredentialItem[]>([])
  const [channels, setChannels] = useState<NotificationChannelItem[]>([])
  const [repositories, setRepositories] = useState<CodeRepositoryItem[]>([])
  const [automations, setAutomations] = useState<AutomationItem[]>([])

  // Estado volátil do formulário
  const [draft, setDraft] = useState<PlaygroundDraftState>(() => loadStoredDraft())
  const [configTab, setConfigTab] = useState<
    'code' | 'general' | 'provider' | 'resources' | 'inputs'
  >('code')

  // Execução ao vivo (painel direito)
  const [submitting, setSubmitting] = useState(false)
  const [canceling, setCanceling] = useState(false)
  const [activeExecutionId, setActiveExecutionId] = useState<string | null>(null)
  const [executionDetail, setExecutionDetail] = useState<ExecutionDetail | null>(null)
  const [liveLines, setLiveLines] = useState<string[]>([])
  const [outputTab, setOutputTab] = useState<'response' | 'logs' | 'artifacts' | 'deliveries'>(
    'logs',
  )
  const [showRawResponse, setShowRawResponse] = useState(false)
  const [showRawLogs, setShowRawLogs] = useState(false)
  const [copiedResponse, setCopiedResponse] = useState(false)
  const logEndRef = useRef<HTMLDivElement | null>(null)
  const promptRef = useRef<HTMLTextAreaElement | null>(null)
  const scriptRef = useRef<HTMLTextAreaElement | null>(null)

  // Filtros da aba Recursos (idênticos ao modal de Automação)
  const [credTypeFilter, setCredTypeFilter] = useState<string>('ALL')
  const [credSearch, setCredSearch] = useState('')
  const [channelSearch, setChannelSearch] = useState('')
  const [repoSearch, setRepoSearch] = useState('')
  const [isDraggingOverEditor, setIsDraggingOverEditor] = useState(false)
  const [showResourcesPanel, setShowResourcesPanel] = useState(false)
  const [lastFocusedEditor, setLastFocusedEditor] = useState<'script' | 'prompt'>('script')

  // Modal: Pré-visualização do Prompt Final
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewText, setPreviewText] = useState('')
  const [previewIsCustom, setPreviewIsCustom] = useState(false)
  const [previewCopied, setPreviewCopied] = useState(false)

  // Modal: Carregar de Automação
  const [loadDialogOpen, setLoadDialogOpen] = useState(false)
  const [loadSearch, setLoadSearch] = useState('')

  // Modal: Salvar como Automação
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [saveSlug, setSaveSlug] = useState('')
  const [saveSlugTouched, setSaveSlugTouched] = useState(false)
  const [saveCategory, setSaveCategory] = useState('Geral')
  const [saveDescription, setSaveDescription] = useState('')
  const [savingAutomation, setSavingAutomation] = useState(false)

  // Carrega catálogos iniciais
  useEffect(() => {
    let active = true
    setLoadingCatalogs(true)
    Promise.all([
      api.listAiProviders({ perPage: 500 }),
      api.listCredentials({ perPage: 500 }),
      api.listChannels({ perPage: 500 }),
      api.listRepositories({ perPage: 500 }).catch(() => ({ items: [] as CodeRepositoryItem[] })),
      api.listAutomations({ perPage: 500 }),
    ])
      .then(([provsRes, credsRes, chansRes, reposRes, autosRes]) => {
        if (!active) return
        setProviders(provsRes.items)
        setCredentials(credsRes.items)
        setChannels(chansRes.items)
        setRepositories(reposRes.items ?? [])
        setAutomations(autosRes.items)

        // Se nenhum provedor estiver selecionado no rascunho, pré-seleciona o primeiro ativo
        setDraft((prev) => {
          if (prev.aiProviderId !== 'none') return prev
          const firstEnabled = provsRes.items.find((p) => p.isEnabled)
          if (!firstEnabled) return prev
          return { ...prev, aiProviderId: firstEnabled.id }
        })
      })
      .finally(() => {
        if (active) setLoadingCatalogs(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Recebe rascunho via navigation state ("Reabrir no Playground" ou "Abrir no Playground")
  useEffect(() => {
    const navState = location.state as
      | {
          playgroundConfig?: PlaygroundConfigPayload
          inputArgs?: Record<string, unknown>
          attachments?: AttachmentItem[]
          automation?: AutomationItem
        }
      | null
    if (!navState) return

    if (navState.playgroundConfig) {
      setDraft(
        buildDraftFromConfig(
          navState.playgroundConfig,
          navState.inputArgs,
          navState.attachments,
        ),
      )
      navigate(location.pathname, { replace: true, state: null })
    } else if (navState.automation) {
      setDraft(buildDraftFromAutomation(navState.automation))
      navigate(location.pathname, { replace: true, state: null })
    }
  }, [location.state, location.pathname, navigate])

  // Persiste rascunho localmente
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
    } catch {
      // ignora erro de quota
    }
  }, [draft])

  // Conecta SSE quando há uma execução ativa
  useEffect(() => {
    if (!activeExecutionId) return
    let closed = false

    const loadDetail = async () => {
      try {
        const data = await api.getExecution(activeExecutionId)
        if (!closed) {
          setExecutionDetail(data)
          if (data.rawLogs && liveLines.length === 0) {
            setLiveLines(data.rawLogs.split('\n'))
          }
        }
      } catch {
        // ignora erro transitório
      }
    }

    loadDetail()

    const es = new EventSource(api.getExecutionStreamUrl(activeExecutionId))
    const streamed: string[] = []

    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as {
          event?: string
          line?: string
        }
        if (payload.event === 'line' && typeof payload.line === 'string') {
          streamed.push(payload.line)
          setLiveLines([...streamed])
        } else if (payload.event === 'done') {
          es.close()
          api
            .getExecution(activeExecutionId)
            .then((data) => {
              if (!closed) {
                setExecutionDetail(data)
                setOutputTab('response')
                const purgedIds = new Set(
                  (data.attachments ?? [])
                    .filter((a) => a.ephemeralPurged || !a.storedInContainer)
                    .map((a) => a.id),
                )
                if (purgedIds.size > 0) {
                  setDraft((prev) => ({
                    ...prev,
                    attachments: prev.attachments.filter((a) => !purgedIds.has(a.id)),
                  }))
                }
              }
            })
            .catch(() => undefined)
        }
      } catch {
        streamed.push(event.data)
        setLiveLines([...streamed])
      }
    }

    es.onerror = () => {
      es.close()
    }

    return () => {
      closed = true
      es.close()
    }
  }, [activeExecutionId])

  useEffect(() => {
    if (outputTab === 'logs') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [liveLines.length, outputTab])

  const enabledProviders = useMemo(() => providers.filter((p) => p.isEnabled), [providers])
  const cliProviders = useMemo(
    () =>
      enabledProviders.filter(
        (p) => (p.connectionType ?? (API_DRIVERS.has(p.driver) ? 'API' : 'CLI')) === 'CLI',
      ),
    [enabledProviders],
  )
  const apiProviders = useMemo(
    () =>
      enabledProviders.filter(
        (p) => (p.connectionType ?? (API_DRIVERS.has(p.driver) ? 'API' : 'CLI')) === 'API',
      ),
    [enabledProviders],
  )

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === draft.aiProviderId) ?? null,
    [providers, draft.aiProviderId],
  )

  const providerModels = useMemo(() => {
    if (!selectedProvider) return []
    if (selectedProvider.modelCatalog && selectedProvider.modelCatalog.length > 0) {
      return selectedProvider.modelCatalog.map((m) => ({
        value: m.slug,
        label: m.displayName || m.slug,
      }))
    }
    return (selectedProvider.availableModels ?? []).map((m) => ({ value: m, label: m }))
  }, [selectedProvider])

  const selectedModelLabel = useMemo(() => {
    if (draft.aiModel === 'default') return 'Padrão do provedor'
    const found = providerModels.find((m) => m.value === draft.aiModel)
    return found ? found.label : draft.aiModel
  }, [draft.aiModel, providerModels])

  const allAvailableTags = useMemo(() => {
    const set = new Set<string>()
    for (const c of credentials) {
      for (const t of c.tags ?? []) {
        if (t.trim()) set.add(t.trim())
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [credentials])

  const credentialCategoryOptions = useMemo(() => {
    const knownOrder: CredentialType[] = [
      'SSH',
      'POSTGRESQL',
      'GITHUB_CLI',
      'AWS_CLI',
      'SUPABASE_CLI',
      'PORTAINER',
      'N8N',
      'DATADOG',
      'GRAFANA',
      'UPTIME_KUMA',
      'CUSTOM_ENV',
    ]
    const seen = new Set<string>()
    const opts: Array<{ value: string; label: string }> = []
    for (const type of knownOrder) {
      seen.add(type)
      opts.push({
        value: type,
        label: CREDENTIAL_CATEGORY_LABELS[type] || type,
      })
    }
    for (const cred of credentials) {
      if (!seen.has(cred.type)) {
        seen.add(cred.type)
        opts.push({
          value: cred.type,
          label: CREDENTIAL_CATEGORY_LABELS[cred.type] || cred.type,
        })
      }
    }
    return opts
  }, [credentials])

  const filteredCredentials = useMemo(() => {
    const q = credSearch.trim().toLowerCase()
    return credentials.filter((c) => {
      if (credTypeFilter !== 'ALL' && c.type !== credTypeFilter) {
        return false
      }
      if (!q) return true
      const typeLabel = (CREDENTIAL_CATEGORY_LABELS[c.type] || c.type).toLowerCase()
      const envKeysMatch = getCredentialEnvKeys(c).some((k) =>
        k.toLowerCase().includes(q),
      )
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q) ||
        typeLabel.includes(q) ||
        envKeysMatch
      )
    })
  }, [credentials, credSearch, credTypeFilter])

  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase()
    if (!q) return channels
    return channels.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.slug.toLowerCase().includes(q) ||
        ch.type.toLowerCase().includes(q),
    )
  }, [channels, channelSearch])

  const filteredCodeRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase()
    if (!q) return repositories
    return repositories.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.slug.toLowerCase().includes(q) ||
        r.defaultBranch.toLowerCase().includes(q) ||
        (r.language || '').toLowerCase().includes(q),
    )
  }, [repositories, repoSearch])

  const linkedCredentials = useMemo(() => {
    const map = new Map<string, CredentialItem>()
    for (const c of credentials) {
      if (draft.credentialIds.includes(c.id)) {
        map.set(c.id, c)
      } else if (
        draft.tagFilters.length > 0 &&
        (c.tags ?? []).some((t) => draft.tagFilters.includes(t))
      ) {
        map.set(c.id, c)
      }
    }
    return Array.from(map.values())
  }, [credentials, draft.credentialIds, draft.tagFilters])

  const linkedChannels = useMemo(
    () => channels.filter((ch) => draft.channelIds.includes(ch.id)),
    [channels, draft.channelIds],
  )

  const linkedRepositories = useMemo<LinkedRepositoryResource[]>(() => {
    if (draft.repositoryAccessMode === 'NONE') return []
    if (draft.repositoryAccessMode === 'ALL') {
      return repositories
        .filter((r) => r.status === 'READY' || r.status === 'SYNCING')
        .map((repository) => ({
          repository,
          permission: draft.defaultRepositoryPermission,
        }))
    }
    return repositories
      .filter((r) => Boolean(draft.repositoryBindings[r.id]))
      .map((repository) => ({
        repository,
        permission: draft.repositoryBindings[repository.id] ?? 'READ_ONLY',
      }))
  }, [
    repositories,
    draft.repositoryAccessMode,
    draft.defaultRepositoryPermission,
    draft.repositoryBindings,
  ])

  const { readableLogs, extractedResponse, hasJsonStreamEvents } = useMemo(
    () => parseRawLogLines(liveLines),
    [liveLines],
  )

  const displayResponse = useMemo(() => {
    const saved = executionDetail?.aiResponse?.trim() || ''
    if ((!saved || saved === 'Execução concluída.') && extractedResponse) {
      return extractedResponse
    }
    return saved
  }, [executionDetail?.aiResponse, extractedResponse])

  const isRunning =
    executionDetail?.status === 'QUEUED' || executionDetail?.status === 'RUNNING'

  const updateDraft = <K extends keyof PlaygroundDraftState>(
    key: K,
    value: PlaygroundDraftState[K],
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
  }

  const handleInsertToken = (token: string) => {
    const isScript =
      draft.executionMode === 'SCRIPT_ONLY' ||
      (draft.executionMode === 'HYBRID_SCRIPT_THEN_AI' && lastFocusedEditor === 'script')
    const textarea = isScript ? scriptRef.current : promptRef.current
    const current = isScript ? draft.scriptContent : draft.promptTemplate
    if (!textarea) {
      updateDraft(
        isScript ? 'scriptContent' : 'promptTemplate',
        `${current}${current.endsWith(' ') || !current ? '' : ' '}${token}`,
      )
      return
    }
    const start = textarea.selectionStart ?? current.length
    const end = textarea.selectionEnd ?? current.length
    const next = current.slice(0, start) + token + current.slice(end)
    updateDraft(isScript ? 'scriptContent' : 'promptTemplate', next)
    requestAnimationFrame(() => {
      textarea.focus()
      const caret = start + token.length
      textarea.setSelectionRange(caret, caret)
    })
  }

  const handleEditorDrop = (e: React.DragEvent<HTMLTextAreaElement>) => {
    e.preventDefault()
    setIsDraggingOverEditor(false)
    if (!canExecute) return
    const token = e.dataTransfer.getData('text/plain')
    if (token) {
      handleInsertToken(token)
    }
  }

  const handleOpenPromptPreview = async () => {
    setPreviewOpen(true)
    setPreviewLoading(true)
    setPreviewCopied(false)
    try {
      const res = await api.previewPrompt({
        promptTemplate: draft.promptTemplate,
        credentialIds: draft.credentialIds,
        channelIds: draft.channelIds,
        repositoryAccessMode: draft.repositoryAccessMode,
        defaultRepositoryPermission: draft.defaultRepositoryPermission,
        repositoryBindings:
          draft.repositoryAccessMode === 'SELECTED'
            ? Object.entries(draft.repositoryBindings).map(([repositoryId, permission]) => ({
                repositoryId,
                permission,
              }))
            : [],
        automationName: draft.title.trim() || 'Playground',
        automationSlug: 'playground',
        attachmentIds: draft.attachments.map((a) => a.id),
        artifactsEnabled: draft.artifactsEnabled,
        artifactsPublicByDefault: draft.artifactsEnabled
          ? draft.artifactsPublicByDefault
          : false,
      })
      setPreviewText(res.finalPrompt)
      setPreviewIsCustom(res.isCustomEnvelope)
    } catch (err) {
      setPreviewOpen(false)
      toastError(
        err instanceof Error ? err.message : 'Erro ao gerar pré-visualização.',
      )
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleCopyPreview = async () => {
    if (!previewText) return
    await navigator.clipboard.writeText(previewText)
    setPreviewCopied(true)
    setTimeout(() => setPreviewCopied(false), 1800)
  }

  const handleExecute = async () => {
    if (!canExecute || submitting) return

    const needsScript =
      draft.executionMode === 'SCRIPT_ONLY' ||
      draft.executionMode === 'HYBRID_SCRIPT_THEN_AI'
    const needsAi =
      draft.executionMode === 'AI_PROMPT' ||
      draft.executionMode === 'HYBRID_SCRIPT_THEN_AI'

    if (needsScript && !draft.scriptContent.trim()) {
      toastError('Informe o script Bash para executar neste modo.')
      setConfigTab('code')
      return
    }
    if (needsAi && !draft.promptTemplate.trim()) {
      toastError('Escreva um prompt antes de executar no Playground.')
      setConfigTab('code')
      return
    }
    if (needsAi && (!draft.aiProviderId || draft.aiProviderId === 'none')) {
      toastError('Selecione um provedor de IA na aba Provedor.')
      setConfigTab('provider')
      return
    }

    const inputArgs: Record<string, unknown> = {}
    for (const pair of draft.customArgs) {
      const k = pair.key.trim()
      if (k) inputArgs[k] = pair.value
    }
    if (draft.webhookPayloadText.trim()) {
      try {
        inputArgs.webhook = JSON.parse(draft.webhookPayloadText.trim())
      } catch {
        inputArgs.webhook = draft.webhookPayloadText.trim()
      }
    }

    const timeoutParsed = Math.max(10, Math.min(3600, parseInt(draft.timeoutSec, 10) || 300))
    const aiOptions: Record<string, unknown> = {}
    if (draft.aiEffort && draft.aiEffort !== 'default') {
      aiOptions.effort = draft.aiEffort
    }

    const repositoryBindings = Object.entries(draft.repositoryBindings).map(
      ([repositoryId, permission]) => ({ repositoryId, permission }),
    )

    setSubmitting(true)
    setLiveLines([])
    setExecutionDetail(null)
    setOutputTab('logs')

    try {
      const res = await api.executePlayground({
        title: draft.title.trim() || undefined,
        executionMode: draft.executionMode,
        scriptContent: needsScript ? draft.scriptContent : null,
        promptTemplate: needsAi ? draft.promptTemplate : null,
        timeoutSec: timeoutParsed,
        aiProviderId: needsAi ? draft.aiProviderId : null,
        aiModel: needsAi && draft.aiModel !== 'default' ? draft.aiModel : null,
        aiOptions: needsAi ? aiOptions : {},
        credentialIds: draft.credentialIds,
        tagFilters: draft.tagFilters,
        channelIds: draft.channelIds,
        repositoryAccessMode: draft.repositoryAccessMode,
        defaultRepositoryPermission: draft.defaultRepositoryPermission,
        repositoryBindings:
          draft.repositoryAccessMode === 'SELECTED' ? repositoryBindings : [],
        artifactsEnabled: draft.artifactsEnabled,
        artifactsPublicByDefault: Boolean(
          draft.artifactsEnabled && draft.artifactsPublicByDefault,
        ),
        attachmentIds: draft.attachments.map((a) => a.id),
        inputArgs,
      })

      setActiveExecutionId(res.executionId)
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : 'Erro ao disparar execução no Playground.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleCancel = async () => {
    if (!activeExecutionId || canceling) return
    setCanceling(true)
    try {
      await api.cancelExecution(activeExecutionId)
    } finally {
      setCanceling(false)
    }
  }

  const handleReset = () => {
    const firstEnabled = enabledProviders[0]?.id ?? 'none'
    setDraft({ ...DEFAULT_DRAFT, aiProviderId: firstEnabled })
  }

  const openSaveAsAutomation = () => {
    const suggestedName = draft.title.replace(/\s*\(Playground\)\s*$/i, '').trim()
    setSaveName(suggestedName)
    setSaveSlug(slugify(suggestedName))
    setSaveSlugTouched(false)
    setSaveCategory('Geral')
    setSaveDescription('')
    setSaveDialogOpen(true)
  }

  const handleSaveAsAutomation = async (e: FormEvent) => {
    e.preventDefault()
    const cleanName = saveName.trim()
    const cleanSlug = saveSlug.trim().toLowerCase()
    if (cleanName.length < 2) {
      toastError('Informe um nome com pelo menos 2 caracteres.')
      return
    }
    if (!/^[a-z0-9-]+$/.test(cleanSlug) || cleanSlug.length < 2) {
      toastError('O slug deve conter apenas letras minúsculas, números e hífens.')
      return
    }

    const timeoutParsed = Math.max(10, Math.min(3600, parseInt(draft.timeoutSec, 10) || 300))
    const needsScript =
      draft.executionMode === 'SCRIPT_ONLY' ||
      draft.executionMode === 'HYBRID_SCRIPT_THEN_AI'
    const needsAi =
      draft.executionMode === 'AI_PROMPT' ||
      draft.executionMode === 'HYBRID_SCRIPT_THEN_AI'

    const aiOptions: Record<string, unknown> = {}
    if (draft.aiEffort && draft.aiEffort !== 'default') {
      aiOptions.effort = draft.aiEffort
    }

    const repositoryBindings = Object.entries(draft.repositoryBindings).map(
      ([repositoryId, permission]) => ({ repositoryId, permission }),
    )

    setSavingAutomation(true)
    try {
      const created = await api.createAutomation({
        name: cleanName,
        slug: cleanSlug,
        category: saveCategory.trim() || 'Geral',
        description: saveDescription.trim(),
        isEnabled: true,
        executionMode: draft.executionMode,
        scriptContent: needsScript ? draft.scriptContent : null,
        promptTemplate: needsAi ? draft.promptTemplate : null,
        timeoutSec: timeoutParsed,
        aiProviderId: needsAi && draft.aiProviderId !== 'none' ? draft.aiProviderId : null,
        aiModel: needsAi && draft.aiModel !== 'default' ? draft.aiModel : null,
        aiOptions: needsAi ? aiOptions : {},
        allowManual: true,
        credentialIds: draft.credentialIds,
        tagFilters: draft.tagFilters,
        channelIds: draft.channelIds,
        repositoryAccessMode: draft.repositoryAccessMode,
        defaultRepositoryPermission: draft.defaultRepositoryPermission,
        repositoryBindings:
          draft.repositoryAccessMode === 'SELECTED' ? repositoryBindings : [],
        artifactsEnabled: draft.artifactsEnabled,
        artifactsPublicByDefault: Boolean(
          draft.artifactsEnabled && draft.artifactsPublicByDefault,
        ),
        attachmentIds: draft.attachments.map((a) => a.id),
      })
      setAutomations((prev) => [created, ...prev])
      setSaveDialogOpen(false)
      toastSuccess('Automação salva com sucesso.')
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : 'Erro ao salvar como automação.',
      )
    } finally {
      setSavingAutomation(false)
    }
  }

  const filteredAutomations = useMemo(() => {
    const q = loadSearch.trim().toLowerCase()
    if (!q) return automations
    return automations.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q),
    )
  }, [automations, loadSearch])

  const resourcesCount =
    draft.credentialIds.length +
    draft.tagFilters.length +
    draft.channelIds.length +
    (draft.repositoryAccessMode === 'ALL'
      ? repositories.length
      : draft.repositoryAccessMode === 'SELECTED'
        ? Object.keys(draft.repositoryBindings).length
        : 0)

  if (loadingCatalogs) {
    return <LoadingState />
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FlaskConical className="size-6 text-pink-600 dark:text-pink-400" />
            Playground
          </h1>
          <p className="text-sm text-muted-foreground">
            Monte e execute configurações voláteis de automação. Logs, respostas e artefatos são
            registrados normalmente no histórico.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setLoadSearch('')
              setLoadDialogOpen(true)
            }}
          >
            <Download className="mr-1.5 size-4" />
            Carregar de Automação
          </Button>
          {canExecute && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openSaveAsAutomation}
            >
              <Save className="mr-1.5 size-4" />
              Salvar como Automação
            </Button>
          )}
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={submitting || isRunning}
                >
                  <RotateCcw className="mr-1.5 size-4" />
                  Limpar
                </Button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Limpar rascunho do Playground?</AlertDialogTitle>
                <AlertDialogDescription>
                  O prompt, script Bash, recursos vinculados e parâmetros de entrada preenchidos no
                  rascunho atual serão descartados.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleReset}>Limpar rascunho</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          {isRunning ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleCancel}
              disabled={canceling}
            >
              {canceling ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <Ban className="mr-1.5 size-4" />
              )}
              Cancelar execução
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={handleExecute}
              disabled={!canExecute || submitting}
            >
              {submitting ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <Play className="mr-1.5 size-4" />
              )}
              Executar agora
            </Button>
          )}
        </div>
      </div>

      {/* Split View: Esquerda (Configuração) | Direita (Execução ao vivo) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* PAINEL ESQUERDO: CONFIGURAÇÃO */}
        <Card className="xl:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Configuração da execução</CardTitle>
            <CardDescription>
              {MODE_LABELS[draft.executionMode]}
              {draft.executionMode !== 'SCRIPT_ONLY' && selectedProvider
                ? ` · ${selectedProvider.name}${draft.aiModel !== 'default' ? ` (${selectedModelLabel})` : ''}`
                : ''}
            </CardDescription>
          </CardHeader>

          <CardContent>
            <Tabs
              value={configTab}
              onValueChange={(v) =>
                setConfigTab(
                  v as 'code' | 'general' | 'provider' | 'resources' | 'inputs',
                )
              }
            >
              <TabsList className="w-full md:grid md:grid-cols-5">
                <TabsTrigger value="code">
                  {draft.executionMode === 'SCRIPT_ONLY' ? 'Script Bash' : 'Prompt'}
                </TabsTrigger>
                <TabsTrigger value="general">Geral</TabsTrigger>
                <TabsTrigger value="provider">Provedor</TabsTrigger>
                <TabsTrigger value="resources" className="gap-1.5">
                  <span>Recursos</span>
                  {resourcesCount > 0 && (
                    <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                      {resourcesCount}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="inputs" className="gap-1.5">
                  Entrada
                  {draft.attachments.length > 0 && (
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                      {draft.attachments.length}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>

              {/* ABA 1: PROMPT / SCRIPT */}
              <TabsContent value="code" className="mt-4 space-y-4">
                <div
                  className={cn(
                    'grid gap-4',
                    showResourcesPanel && 'lg:grid-cols-[minmax(0,1fr)_290px]',
                  )}
                >
                  <div className="min-w-0 space-y-4">
                    {(draft.executionMode === 'SCRIPT_ONLY' ||
                      draft.executionMode === 'HYBRID_SCRIPT_THEN_AI') && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Label htmlFor="pg-script">Script Bash</Label>
                            <Popover>
                              <PopoverTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label="Informações sobre variáveis de ambiente"
                                    className="inline-flex size-5 items-center justify-center rounded-full text-sky-600 transition-colors hover:bg-sky-500/10 dark:text-sky-400"
                                  >
                                    <Info className="size-3.5" />
                                  </button>
                                }
                              />
                              <PopoverContent
                                align="start"
                                className="w-80 text-xs leading-relaxed"
                              >
                                <p className="font-medium text-foreground">
                                  Injeção automática de credenciais
                                </p>
                                <p className="mt-1 text-muted-foreground">
                                  As credenciais e recursos vinculados ficam
                                  disponíveis automaticamente no ambiente de
                                  execução. Caso queira posicionar variáveis
                                  manualmente, abra o painel <strong>Recursos</strong>.
                                </p>
                              </PopoverContent>
                            </Popover>
                          </div>

                          <PromptContextToggleButton
                            open={showResourcesPanel}
                            onToggle={() => setShowResourcesPanel((prev) => !prev)}
                            count={resourcesCount + draft.attachments.length}
                          />
                        </div>
                        <BashScriptEditor
                          ref={scriptRef}
                          id="pg-script"
                          rows={draft.executionMode === 'SCRIPT_ONLY' ? 15 : 7}
                          placeholder={"#!/usr/bin/env bash\nset -euo pipefail\necho 'Coletando informações...'"}
                          value={draft.scriptContent}
                          onFocus={() => setLastFocusedEditor('script')}
                          onChange={(e) => updateDraft('scriptContent', e.target.value)}
                          onDragOver={(e) => {
                            e.preventDefault()
                            e.dataTransfer.dropEffect = 'copy'
                            setIsDraggingOverEditor(true)
                          }}
                          onDragLeave={() => setIsDraggingOverEditor(false)}
                          onDrop={handleEditorDrop}
                          isDraggingOver={isDraggingOverEditor}
                          disabled={!canExecute}
                        />
                      </div>
                    )}

                    {(draft.executionMode === 'AI_PROMPT' ||
                      draft.executionMode === 'HYBRID_SCRIPT_THEN_AI') && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Label htmlFor="pg-prompt">
                              Prompt para o Agente de IA
                            </Label>
                            <Popover>
                              <PopoverTrigger
                                render={
                                  <button
                                    type="button"
                                    aria-label="Como funcionam as credenciais no prompt"
                                    className="inline-flex size-5 items-center justify-center rounded-full text-sky-600 transition-colors hover:bg-sky-500/10 dark:text-sky-400"
                                  >
                                    <Info className="size-3.5" />
                                  </button>
                                }
                              />
                              <PopoverContent
                                align="start"
                                className="w-80 text-xs leading-relaxed"
                              >
                                <p className="font-medium text-foreground">
                                  Contexto automático de credenciais
                                </p>
                                <p className="mt-1 text-muted-foreground">
                                  As credenciais vinculadas em{' '}
                                  <strong>Recursos</strong> são injetadas
                                  automaticamente no contexto da IA — você não
                                  precisa escrever variáveis manualmente. Se
                                  quiser referenciar um item específico no
                                  texto, abra o painel <strong>Recursos</strong>.
                                </p>
                              </PopoverContent>
                            </Popover>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={handleOpenPromptPreview}
                            >
                              <Eye className="mr-1.5 size-3.5" />
                              Visualizar prompt final
                            </Button>
                            {draft.executionMode === 'AI_PROMPT' && (
                              <PromptContextToggleButton
                                open={showResourcesPanel}
                                onToggle={() => setShowResourcesPanel((prev) => !prev)}
                                count={resourcesCount + draft.attachments.length}
                              />
                            )}
                          </div>
                        </div>
                        <Textarea
                          ref={promptRef}
                          id="pg-prompt"
                          rows={draft.executionMode === 'AI_PROMPT' ? 16 : 9}
                          className={cn(
                            'text-sm leading-relaxed transition-all',
                            isDraggingOverEditor &&
                              'border-primary ring-2 ring-primary/30',
                          )}
                          placeholder="Ex: Faça uma varredura nessas máquinas SSH e reporte o uso de RAM, uso de disco e de CPU em um resumo bem formatado."
                          value={draft.promptTemplate}
                          onFocus={() => setLastFocusedEditor('prompt')}
                          onChange={(e) => updateDraft('promptTemplate', e.target.value)}
                          onDragOver={(e) => {
                            e.preventDefault()
                            e.dataTransfer.dropEffect = 'copy'
                            setIsDraggingOverEditor(true)
                          }}
                          onDragLeave={() => setIsDraggingOverEditor(false)}
                          onDrop={handleEditorDrop}
                          disabled={!canExecute}
                        />
                        {draft.executionMode === 'HYBRID_SCRIPT_THEN_AI' && (
                          <p className="text-[11px] text-muted-foreground">
                            Use <code>{'{{script_output}}'}</code> para injetar a saída do script
                            Bash no prompt.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {showResourcesPanel && (
                    <div>
                      <PromptContextPanel
                        mode={draft.executionMode}
                        linkedCredentials={linkedCredentials}
                        linkedChannels={linkedChannels}
                        linkedRepositories={linkedRepositories}
                        linkedAttachments={draft.attachments}
                        repositoryAccessMode={draft.repositoryAccessMode}
                        onInsertToken={handleInsertToken}
                        onGoToResources={() => setConfigTab('resources')}
                        onGoToAttachments={() => setConfigTab('inputs')}
                        onCollapse={() => setShowResourcesPanel(false)}
                        disabled={!canExecute}
                      />
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* ABA 2: GERAL */}
              <TabsContent value="general" className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="pg-title">Título da execução (opcional)</Label>
                    <Input
                      id="pg-title"
                      placeholder="Ex: Diagnóstico rápido SSH produção"
                      value={draft.title}
                      onChange={(e) => updateDraft('title', e.target.value)}
                      disabled={!canExecute}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Facilita localizar esta execução na lista de Execuções e Artefatos. Se vazio,
                      será registrada como &quot;Playground&quot;.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Modo de execução</Label>
                    <Select
                      value={draft.executionMode}
                      onValueChange={(val) => {
                        if (val) updateDraft('executionMode', val as ExecutionMode)
                      }}
                      disabled={!canExecute}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>{MODE_LABELS[draft.executionMode]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AI_PROMPT">Prompt de IA</SelectItem>
                        <SelectItem value="SCRIPT_ONLY">Script Bash Puro</SelectItem>
                        <SelectItem value="HYBRID_SCRIPT_THEN_AI">
                          Híbrido (Script → IA)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Artefatos (idêntico ao modal de Automação) */}
                <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <FileText className="size-4 text-violet-600 dark:text-violet-400" />
                    <span>Artefatos de Execução</span>
                  </div>

                  <div className="divide-y">
                    <div className="flex items-center justify-between gap-4 pb-3">
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="pg-artifacts-enabled"
                          className="cursor-pointer text-sm font-medium leading-none"
                        >
                          Habilitar geração de artefatos
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Permite gerar e disponibilizar arquivos nos formatos habilitados em
                          Configurações (como relatórios Markdown, tabelas CSV e exportações).
                        </p>
                      </div>
                      <Switch
                        id="pg-artifacts-enabled"
                        checked={draft.artifactsEnabled}
                        disabled={!canExecute}
                        onCheckedChange={(enabled) => {
                          updateDraft('artifactsEnabled', enabled)
                          if (!enabled) {
                            updateDraft('artifactsPublicByDefault', false)
                          }
                        }}
                        aria-label="Habilitar geração de artefatos"
                      />
                    </div>

                    <div
                      className={cn(
                        'flex items-center justify-between gap-4 pt-3 transition-opacity',
                        !draft.artifactsEnabled && 'opacity-50',
                      )}
                    >
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="pg-artifacts-public"
                          className={cn(
                            'flex items-center gap-1.5 text-sm font-medium leading-none',
                            draft.artifactsEnabled
                              ? 'cursor-pointer'
                              : 'cursor-not-allowed',
                          )}
                        >
                          <Globe className="size-3.5 text-muted-foreground" />
                          Disponibilizar artefatos gerados publicamente
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Quando ativado, os artefatos gerados por esta execução poderão ser lidos
                          via link público (sem login), sem acesso ao restante do sistema. A
                          visibilidade também pode ser alterada individualmente na tela de
                          Artefatos.
                        </p>
                      </div>
                      <Switch
                        id="pg-artifacts-public"
                        checked={draft.artifactsEnabled && draft.artifactsPublicByDefault}
                        disabled={!canExecute || !draft.artifactsEnabled}
                        onCheckedChange={(checked) =>
                          updateDraft('artifactsPublicByDefault', checked)
                        }
                        aria-label="Disponibilizar artefatos gerados publicamente"
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* ABA 3: PROVEDOR */}
              <TabsContent value="provider" className="mt-4 space-y-4">
                {draft.executionMode !== 'SCRIPT_ONLY' ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Provedor de IA</Label>
                      <Select
                        value={draft.aiProviderId}
                        onValueChange={(val) => {
                          if (val && val !== 'none') {
                            setDraft((prev) => ({
                              ...prev,
                              aiProviderId: val,
                              aiModel: 'default',
                              aiEffort: 'default',
                            }))
                          }
                        }}
                        disabled={!canExecute}
                      >
                        <SelectTrigger
                          className={cn(
                            'w-full',
                            !selectedProvider && 'text-muted-foreground',
                          )}
                        >
                          <SelectValue>
                            {selectedProvider
                              ? selectedProvider.name
                              : 'Selecione um provedor...'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {cliProviders.length > 0 && (
                            <SelectGroup>
                              <SelectLabel>Agentes Binários (CLI)</SelectLabel>
                              {cliProviders.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          )}
                          {apiProviders.length > 0 && (
                            <SelectGroup>
                              <SelectLabel>Agentes via API</SelectLabel>
                              {apiProviders.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          )}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Modelo</Label>
                      <Select
                        value={draft.aiModel}
                        onValueChange={(val) => {
                          if (val) updateDraft('aiModel', val)
                        }}
                        disabled={!canExecute || draft.aiProviderId === 'none'}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>{selectedModelLabel}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="default">Padrão do provedor</SelectItem>
                          {providerModels.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Nível de esforço</Label>
                      <Select
                        value={draft.aiEffort}
                        onValueChange={(val) => {
                          if (val) updateDraft('aiEffort', val)
                        }}
                        disabled={!canExecute || draft.aiProviderId === 'none'}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {EFFORT_LABELS[draft.aiEffort] || draft.aiEffort}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="default">Padrão do provedor</SelectItem>
                          <SelectItem value="low">Baixo (low)</SelectItem>
                          <SelectItem value="medium">Médio (medium)</SelectItem>
                          <SelectItem value="high">Alto (high)</SelectItem>
                          <SelectItem value="xhigh">Muito Alto (xhigh)</SelectItem>
                          <SelectItem value="max">Máximo (max)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pg-timeout">Timeout (segundos)</Label>
                      <Input
                        id="pg-timeout"
                        type="number"
                        min={10}
                        max={3600}
                        value={draft.timeoutSec}
                        onChange={(e) => updateDraft('timeoutSec', e.target.value)}
                        disabled={!canExecute}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="pg-timeout-bash">Timeout (segundos)</Label>
                      <Input
                        id="pg-timeout-bash"
                        type="number"
                        min={10}
                        max={3600}
                        value={draft.timeoutSec}
                        onChange={(e) => updateDraft('timeoutSec', e.target.value)}
                        disabled={!canExecute}
                      />
                    </div>
                    <div className="flex items-end">
                      <p className="text-xs text-muted-foreground">
                        No modo <strong>Script Bash Puro</strong> nenhum provedor de IA é
                        acionado.
                      </p>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* ABA 4: RECURSOS (CREDENCIAIS, CANAIS & REPOSITÓRIOS - idêntico ao modal de Automação) */}
              <TabsContent value="resources" className="mt-4 space-y-5">
                {/* Credenciais */}
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label>Credenciais vinculadas do Hub</Label>
                      <p className="text-xs text-muted-foreground">
                        {draft.credentialIds.length} selecionada(s) de {credentials.length}{' '}
                        disponível(is)
                      </p>
                    </div>
                    {credentials.length > 0 && (
                      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                        <Select
                          value={credTypeFilter}
                          onValueChange={(val) => setCredTypeFilter(val || 'ALL')}
                        >
                          <SelectTrigger
                            className="h-8 w-full text-xs sm:w-56"
                            aria-label="Filtrar credenciais por categoria"
                          >
                            <SelectValue>
                              {credTypeFilter === 'ALL'
                                ? 'Todas as categorias'
                                : CREDENTIAL_CATEGORY_LABELS[
                                    credTypeFilter as CredentialType
                                  ] || credTypeFilter}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="w-auto min-w-60">
                            <SelectItem value="ALL">Todas as categorias</SelectItem>
                            {credentialCategoryOptions.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <div className="relative w-full sm:w-52">
                          <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                          <Input
                            value={credSearch}
                            onChange={(e) => setCredSearch(e.target.value)}
                            placeholder="Buscar credenciais..."
                            className="h-8 pl-8 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {credentials.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhuma credencial cadastrada no Hub ainda.
                    </p>
                  ) : filteredCredentials.length === 0 ? (
                    <div className="flex flex-col items-center gap-1.5 py-3 text-center text-xs text-muted-foreground">
                      <p>Nenhuma credencial corresponde ao filtro selecionado.</p>
                      {(credTypeFilter !== 'ALL' || credSearch.trim() !== '') && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => {
                            setCredTypeFilter('ALL')
                            setCredSearch('')
                          }}
                        >
                          Limpar filtros de busca
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-md border bg-background/50 p-2.5">
                      {filteredCredentials.map((cred) => {
                        const checked = draft.credentialIds.includes(cred.id)
                        const envKeys = getCredentialEnvKeys(cred)
                        return (
                          <label
                            key={cred.id}
                            className="flex cursor-pointer flex-col gap-1 rounded px-1.5 py-1 text-sm hover:bg-muted/50"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Checkbox
                                  checked={checked}
                                  disabled={!canExecute}
                                  onCheckedChange={(val) => {
                                    const next = val
                                      ? Array.from(new Set([...draft.credentialIds, cred.id]))
                                      : draft.credentialIds.filter((id) => id !== cred.id)
                                    updateDraft('credentialIds', next)
                                  }}
                                />
                                <span className="font-medium">{cred.name}</span>
                                <Badge variant="outline" className="text-[10px]">
                                  {cred.type}
                                </Badge>
                              </div>
                              <span className="font-mono text-xs text-muted-foreground">
                                {cred.slug}
                              </span>
                            </div>
                            {envKeys.length > 0 && (
                              <div className="flex flex-wrap gap-1 pl-6">
                                {envKeys.map((envKey) => (
                                  <Badge
                                    key={envKey}
                                    variant="secondary"
                                    className="px-1.5 py-0 font-mono text-[10px] font-normal"
                                  >
                                    ${envKey}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </label>
                        )
                      })}
                    </div>
                  )}

                  {allAvailableTags.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <Label className="text-xs text-muted-foreground">
                        Ou injetar dinamicamente por tag:
                      </Label>
                      <div className="flex flex-wrap gap-1.5">
                        {allAvailableTags.map((tag) => {
                          const active = draft.tagFilters.includes(tag)
                          return (
                            <Button
                              key={tag}
                              type="button"
                              size="sm"
                              variant={active ? 'default' : 'outline'}
                              className="h-6 px-2 text-[11px]"
                              disabled={!canExecute}
                              onClick={() => {
                                const next = active
                                  ? draft.tagFilters.filter((t) => t !== tag)
                                  : [...draft.tagFilters, tag]
                                updateDraft('tagFilters', next)
                              }}
                            >
                              #{tag}
                            </Button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Canais de Notificação */}
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label>Canais de notificação vinculados</Label>
                      <p className="text-xs text-muted-foreground">
                        {draft.channelIds.length} selecionado(s) de {channels.length}{' '}
                        disponível(is)
                      </p>
                    </div>
                    {channels.length > 0 && (
                      <div className="relative w-full sm:w-64">
                        <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                        <Input
                          value={channelSearch}
                          onChange={(e) => setChannelSearch(e.target.value)}
                          placeholder="Buscar canais..."
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                    )}
                  </div>
                  {channels.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhum canal de notificação cadastrado ainda (cadastre em Canais).
                    </p>
                  ) : filteredChannels.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">
                      Nenhum canal corresponde à busca.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-md border bg-background/50 p-2.5">
                      {filteredChannels.map((ch) => {
                        const checked = draft.channelIds.includes(ch.id)
                        return (
                          <label
                            key={ch.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50"
                          >
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={checked}
                                disabled={!canExecute}
                                onCheckedChange={(val) => {
                                  const next = val
                                    ? Array.from(new Set([...draft.channelIds, ch.id]))
                                    : draft.channelIds.filter((id) => id !== ch.id)
                                  updateDraft('channelIds', next)
                                }}
                              />
                              <span className="font-medium">{ch.name}</span>
                              <Badge variant="outline" className="text-[10px]">
                                {ch.type === 'MS_TEAMS'
                                  ? 'Teams'
                                  : ch.type === 'SMTP'
                                    ? 'SMTP'
                                    : 'Webhook'}
                              </Badge>
                              {!ch.isEnabled && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Pausado
                                </Badge>
                              )}
                            </div>
                            <span className="font-mono text-xs text-muted-foreground">
                              {ch.slug}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Repositórios de Código */}
                <div className="space-y-3 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Label>Acesso a Repositórios de Código</Label>
                      <p className="text-xs text-muted-foreground">
                        Define quais repositórios clonados no container e nível de permissão o
                        agente terá nesta execução.
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Escopo de repositórios</Label>
                      <Select
                        value={draft.repositoryAccessMode}
                        onValueChange={(val) => {
                          if (val)
                            updateDraft('repositoryAccessMode', val as RepositoryAccessMode)
                        }}
                        disabled={!canExecute}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {draft.repositoryAccessMode === 'NONE'
                              ? 'Nenhum repositório'
                              : draft.repositoryAccessMode === 'SELECTED'
                                ? 'Repositórios específicos'
                                : 'Todos os repositórios baixados'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NONE">Nenhum repositório</SelectItem>
                          <SelectItem value="SELECTED">Repositórios específicos</SelectItem>
                          <SelectItem value="ALL">Todos os repositórios baixados</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {draft.repositoryAccessMode === 'ALL' && (
                      <div className="space-y-1.5">
                        <Label className="text-xs">Permissão padrão</Label>
                        <Select
                          value={draft.defaultRepositoryPermission}
                          onValueChange={(val) => {
                            if (val)
                              updateDraft(
                                'defaultRepositoryPermission',
                                val as RepositoryPermission,
                              )
                          }}
                          disabled={!canExecute}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>
                              {draft.defaultRepositoryPermission === 'READ_WRITE'
                                ? 'Leitura e Escrita'
                                : 'Somente Leitura'}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="READ_ONLY">Somente Leitura</SelectItem>
                            <SelectItem value="READ_WRITE">Leitura e Escrita</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  {draft.repositoryAccessMode === 'SELECTED' && (
                    <div className="space-y-2">
                      {repositories.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Nenhum repositório baixado ainda (adicione na tela Repositórios de
                          Código).
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-muted-foreground">
                              {Object.keys(draft.repositoryBindings).length} selecionado(s) de{' '}
                              {repositories.length} disponível(is)
                            </span>
                            <div className="relative w-full sm:w-64">
                              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                              <Input
                                value={repoSearch}
                                onChange={(e) => setRepoSearch(e.target.value)}
                                placeholder="Buscar repositórios..."
                                className="h-8 pl-8 text-xs"
                              />
                            </div>
                          </div>
                          {filteredCodeRepos.length === 0 ? (
                            <p className="py-3 text-center text-xs text-muted-foreground">
                              Nenhum repositório corresponde à busca.
                            </p>
                          ) : (
                            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-md border bg-background/50 p-2.5">
                              {filteredCodeRepos.map((repo) => {
                                const isChecked = repo.id in draft.repositoryBindings
                                const perm = draft.repositoryBindings[repo.id] ?? 'READ_ONLY'
                                return (
                                  <div
                                    key={repo.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded px-1.5 py-1 text-sm hover:bg-muted/50"
                                  >
                                    <label className="flex cursor-pointer items-center gap-2">
                                      <Checkbox
                                        checked={isChecked}
                                        disabled={!canExecute}
                                        onCheckedChange={(checked) => {
                                          setDraft((prev) => {
                                            const next = { ...prev.repositoryBindings }
                                            if (checked) {
                                              next[repo.id] = 'READ_ONLY'
                                            } else {
                                              delete next[repo.id]
                                            }
                                            return { ...prev, repositoryBindings: next }
                                          })
                                        }}
                                      />
                                      <span className="font-medium">{repo.fullName}</span>
                                      <Badge
                                        variant="outline"
                                        className="font-mono text-[10px]"
                                      >
                                        {repo.defaultBranch}
                                      </Badge>
                                    </label>

                                    {isChecked && (
                                      <Select
                                        value={perm}
                                        disabled={!canExecute}
                                        onValueChange={(val) => {
                                          if (!val) return
                                          setDraft((prev) => ({
                                            ...prev,
                                            repositoryBindings: {
                                              ...prev.repositoryBindings,
                                              [repo.id]: val as RepositoryPermission,
                                            },
                                          }))
                                        }}
                                      >
                                        <SelectTrigger className="h-7 w-40 text-xs">
                                          <SelectValue>
                                            {perm === 'READ_WRITE'
                                              ? 'Leitura e Escrita'
                                              : 'Somente Leitura'}
                                          </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="READ_ONLY">
                                            Somente Leitura
                                          </SelectItem>
                                          <SelectItem value="READ_WRITE">
                                            Leitura e Escrita
                                          </SelectItem>
                                        </SelectContent>
                                      </Select>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </TabsContent>

              {/* ABA 5: ENTRADA / SIMULAÇÃO (reflexo de Gatilhos) */}
              <TabsContent value="inputs" className="mt-4 space-y-5">
                <AttachmentsUploader
                  attachments={draft.attachments}
                  onChange={(next) => updateDraft('attachments', next)}
                  scope="EXECUTION"
                  disabled={!canExecute}
                  label="Anexos de entrada para o agente"
                  description="Arquivos disponibilizados ao agente durante a execução (com suporte a PDFs, imagens, planilhas Excel, documentos Word, CSV, JSON e texto)."
                />

                <div className="space-y-2.5 rounded-md border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <Label>Variáveis de entrada</Label>
                      <p className="text-xs text-muted-foreground">
                        Valores dinâmicos que podem ser referenciados no prompt usando{' '}
                        <code>{'{{chave}}'}</code>.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canExecute}
                      onClick={() =>
                        updateDraft('customArgs', [
                          ...draft.customArgs,
                          { key: '', value: '' },
                        ])
                      }
                    >
                      <Plus className="mr-1 size-3.5" />
                      Adicionar variável
                    </Button>
                  </div>

                  {draft.customArgs.length === 0 ? (
                    <p className="rounded-md border border-dashed bg-background/50 p-3 text-center text-xs text-muted-foreground">
                      Nenhuma variável de entrada definida.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {draft.customArgs.map((pair, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Input
                            placeholder="nome_da_variavel"
                            className="w-48 font-mono text-xs"
                            value={pair.key}
                            disabled={!canExecute}
                            onChange={(e) => {
                              const next = [...draft.customArgs]
                              next[idx] = { ...pair, key: e.target.value }
                              updateDraft('customArgs', next)
                            }}
                          />
                          <Input
                            placeholder="Valor"
                            className="flex-1 text-xs"
                            value={pair.value}
                            disabled={!canExecute}
                            onChange={(e) => {
                              const next = [...draft.customArgs]
                              next[idx] = { ...pair, value: e.target.value }
                              updateDraft('customArgs', next)
                            }}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 shrink-0"
                            disabled={!canExecute}
                            aria-label="Remover argumento"
                            title="Remover argumento"
                            onClick={() =>
                              updateDraft(
                                'customArgs',
                                draft.customArgs.filter((_, i) => i !== idx),
                              )
                            }
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-md border p-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="pg-webhook-payload">
                      Simular payload de Webhook (opcional)
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Informe um JSON ou texto livre para simular o corpo de um evento recebido via
                      webhook (referenciável no prompt como <code>{'{{webhook.body}}'}</code>).
                    </p>
                  </div>
                  <Textarea
                    id="pg-webhook-payload"
                    rows={6}
                    className="bg-background/50 font-mono text-xs"
                    placeholder='{"event": "alert", "service": "api-prod", "severity": "high"}'
                    value={draft.webhookPayloadText}
                    onChange={(e) => updateDraft('webhookPayloadText', e.target.value)}
                    disabled={!canExecute}
                  />
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* PAINEL DIREITO: EXECUÇÃO AO VIVO */}
        <Card className="flex flex-col xl:col-span-5">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">Saída da execução</CardTitle>
                {executionDetail && renderStatusBadge(executionDetail.status)}
              </div>

              {activeExecutionId && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                  render={<Link to={`/executions/${activeExecutionId}`} />}
                >
                  <ExternalLink className="size-3.5" />
                  Abrir em Execuções
                </Button>
              )}
            </div>

            {executionDetail ? (
              <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                {executionDetail.aiProviderUsed && (
                  <span className="inline-flex items-center gap-1">
                    <Bot className="size-3" />
                    {executionDetail.aiProviderUsed}
                    {executionDetail.aiModelUsed ? ` · ${executionDetail.aiModelUsed}` : ''}
                  </span>
                )}
                {executionDetail.durationMs != null && (
                  <span>{(executionDetail.durationMs / 1000).toFixed(1)}s</span>
                )}
                {executionDetail.exitCode != null && (
                  <span className="font-mono">exit {executionDetail.exitCode}</span>
                )}
              </CardDescription>
            ) : (
              <CardDescription className="text-xs">
                Os logs em tempo real, a resposta final e os artefatos aparecerão aqui.
              </CardDescription>
            )}
          </CardHeader>

          <CardContent className="flex min-h-[480px] flex-1 flex-col">
            {!activeExecutionId ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed p-8 text-center">
                <Sparkles className="mb-3 size-8 text-muted-foreground/60" />
                <p className="text-sm font-medium">Pronto para executar</p>
                <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                  Configure o prompt, provedor e recursos à esquerda e clique em{' '}
                  <strong>Executar agora</strong>.
                </p>
              </div>
            ) : (
              <Tabs
                value={outputTab}
                onValueChange={(v) =>
                  setOutputTab(v as 'response' | 'logs' | 'artifacts' | 'deliveries')
                }
                className="flex flex-1 flex-col"
              >
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="response">Resposta</TabsTrigger>
                  <TabsTrigger value="logs">
                    Logs{liveLines.length > 0 ? ` (${liveLines.length})` : ''}
                  </TabsTrigger>
                  <TabsTrigger value="artifacts">
                    Artefatos
                    {(executionDetail?.artifacts?.length ?? 0) > 0
                      ? ` (${executionDetail?.artifacts?.length})`
                      : ''}
                  </TabsTrigger>
                  <TabsTrigger value="deliveries">
                    Canais
                    {(executionDetail?.deliveries?.length ?? 0) > 0
                      ? ` (${executionDetail?.deliveries?.length})`
                      : ''}
                  </TabsTrigger>
                </TabsList>

                {/* RESPOSTA */}
                <TabsContent value="response" className="mt-3 flex flex-1 flex-col">
                  <div className="mb-2 flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setShowRawResponse((v) => !v)}
                      disabled={!displayResponse}
                    >
                      <Code2 className="mr-1 size-3.5" />
                      {showRawResponse ? 'Renderizado' : 'Texto puro'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      disabled={!displayResponse}
                      onClick={async () => {
                        if (!displayResponse) return
                        await navigator.clipboard.writeText(displayResponse)
                        setCopiedResponse(true)
                        setTimeout(() => setCopiedResponse(false), 1800)
                      }}
                    >
                      {copiedResponse ? (
                        <Check className="mr-1 size-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="mr-1 size-3.5" />
                      )}
                      {copiedResponse ? 'Copiado' : 'Copiar'}
                    </Button>
                  </div>

                  <ScrollArea className="h-[430px] rounded-lg border bg-background p-4">
                    {isRunning && !displayResponse ? (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" />
                        Aguardando conclusão da execução...
                      </div>
                    ) : !displayResponse ? (
                      <p className="text-xs text-muted-foreground">
                        Nenhuma saída textual registrada.
                      </p>
                    ) : showRawResponse ? (
                      <pre className="whitespace-pre-wrap break-words font-mono text-xs">
                        {displayResponse}
                      </pre>
                    ) : (
                      <MarkdownViewer content={displayResponse} />
                    )}
                  </ScrollArea>
                </TabsContent>

                {/* LOGS */}
                <TabsContent value="logs" className="mt-3 flex flex-1 flex-col">
                  {hasJsonStreamEvents && (
                    <div className="mb-2 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setShowRawLogs((v) => !v)}
                      >
                        <Terminal className="mr-1 size-3.5" />
                        {showRawLogs ? 'Logs resumidos' : 'Logs brutos (JSON)'}
                      </Button>
                    </div>
                  )}
                  <ScrollArea className="h-[430px] rounded-lg border bg-zinc-950 p-3 font-mono text-xs text-zinc-100">
                    {(showRawLogs ? liveLines : readableLogs).length === 0 ? (
                      <span className="text-zinc-400">Aguardando logs da execução...</span>
                    ) : (
                      (showRawLogs ? liveLines : readableLogs).map((line, idx) => (
                        <div key={idx} className="whitespace-pre-wrap break-all leading-relaxed">
                          {line}
                        </div>
                      ))
                    )}
                    <div ref={logEndRef} />
                  </ScrollArea>
                </TabsContent>

                {/* ARTEFATOS */}
                <TabsContent value="artifacts" className="mt-3 flex-1">
                  <ScrollArea className="h-[430px] rounded-lg border p-3">
                    {!executionDetail?.artifacts || executionDetail.artifacts.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        Nenhum artefato coletado nesta execução.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {executionDetail.artifacts.map((art) => (
                          <div
                            key={art.id}
                            className="rounded-lg border bg-muted/20 p-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-medium">{art.title}</div>
                                <div className="font-mono text-[11px] text-muted-foreground">
                                  {art.filename}
                                </div>
                              </div>
                              <Badge variant={art.isPublic ? 'secondary' : 'outline'}>
                                {art.isPublic ? 'Público' : 'Privado'}
                              </Badge>
                            </div>
                            {art.summary && (
                              <p className="mt-1.5 text-muted-foreground">{art.summary}</p>
                            )}
                            <div className="mt-2 flex justify-end">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-6 text-[11px]"
                                render={
                                  <Link to={`/executions/${activeExecutionId}?tab=artifacts`} />
                                }
                              >
                                Visualizar artefato
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                </TabsContent>

                {/* ENTREGAS NOS CANAIS */}
                <TabsContent value="deliveries" className="mt-3 flex-1">
                  <ScrollArea className="h-[430px] rounded-lg border p-3">
                    {!executionDetail?.deliveries || executionDetail.deliveries.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        Nenhuma notificação disparada para canais nesta execução.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {executionDetail.deliveries.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-start justify-between gap-2 rounded-lg border p-3 text-xs"
                          >
                            <div>
                              <div className="font-medium">{d.channelName}</div>
                              {d.errorMessage && (
                                <p className="mt-0.5 text-destructive">{d.errorMessage}</p>
                              )}
                            </div>
                            <Badge
                              variant={
                                d.status === 'SENT'
                                  ? 'secondary'
                                  : d.status === 'FAILED'
                                    ? 'destructive'
                                    : 'outline'
                              }
                              className="gap-1"
                            >
                              {d.status === 'SENT' && <CheckCircle2 className="size-3" />}
                              {d.status === 'FAILED' && <XCircle className="size-3" />}
                              {d.status}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                </TabsContent>
              </Tabs>
            )}
          </CardContent>
        </Card>
      </div>

      {/* MODAL: PRÉ-VISUALIZAÇÃO DO PROMPT FINAL */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle>Prompt final enviado ao Agente de IA</DialogTitle>
              <Badge variant={previewIsCustom ? 'secondary' : 'outline'}>
                {previewIsCustom ? 'Modelo personalizado' : 'Modelo padrão'}
              </Badge>
            </div>
            <DialogDescription>
              Esta é a composição exata (sem segredos) que será enviada ao provedor de IA usando o
              modelo global definido em Configurações.
            </DialogDescription>
          </DialogHeader>

          <div className="my-2">
            {previewLoading ? (
              <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Montando pré-visualização...
              </div>
            ) : (
              <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-4 font-mono text-xs leading-relaxed">
                {previewText ||
                  '(Prompt vazio — digite algo na aba Prompt para visualizar.)'}
              </pre>
            )}
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setPreviewOpen(false)
                navigate('/settings?tab=prompt')
              }}
            >
              <Settings2 className="mr-1.5 size-4" />
              Editar modelo global em Configurações
            </Button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!previewText}
                onClick={handleCopyPreview}
              >
                {previewCopied ? (
                  <>
                    <Check className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="mr-1.5 size-3.5" />
                    Copiar
                  </>
                )}
              </Button>
              <Button type="button" size="sm" onClick={() => setPreviewOpen(false)}>
                Fechar
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CARREGAR DE UMA AUTOMAÇÃO */}
      <Dialog open={loadDialogOpen} onOpenChange={setLoadDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Carregar configuração de uma Automação</DialogTitle>
            <DialogDescription>
              Importa prompt, provedor, credenciais, repositórios, canais e opções de artefatos
              para o Playground sem alterar a automação original.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="Buscar automação por nome, slug ou categoria..."
                value={loadSearch}
                onChange={(e) => setLoadSearch(e.target.value)}
              />
            </div>

            <ScrollArea className="h-72 rounded-lg border">
              {filteredAutomations.length === 0 ? (
                <p className="p-6 text-center text-xs text-muted-foreground">
                  Nenhuma automação encontrada.
                </p>
              ) : (
                <div className="divide-y">
                  {filteredAutomations.map((auto) => (
                    <button
                      key={auto.id}
                      type="button"
                      className="flex w-full items-start justify-between gap-3 p-3 text-left transition-colors hover:bg-muted/50"
                      onClick={() => {
                        setDraft(buildDraftFromAutomation(auto))
                        setLoadDialogOpen(false)
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <FileCode2 className="size-4 shrink-0 text-violet-600 dark:text-violet-400" />
                          <span className="truncate">{auto.name}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {auto.category} · {MODE_LABELS[auto.executionMode]}
                          {auto.aiProvider ? ` · ${auto.aiProvider.name}` : ''}
                        </div>
                      </div>
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        Carregar
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL: SALVAR COMO AUTOMAÇÃO */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Salvar como Automação</DialogTitle>
            <DialogDescription>
              Promova a configuração atual do Playground para uma automação persistente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAsAutomation} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="save-auto-name">Nome *</Label>
              <Input
                id="save-auto-name"
                required
                placeholder="Ex: Auditoria diária de containers"
                value={saveName}
                onChange={(e) => {
                  const val = e.target.value
                  setSaveName(val)
                  if (!saveSlugTouched) {
                    setSaveSlug(slugify(val))
                  }
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="save-auto-slug">Slug único *</Label>
              <Input
                id="save-auto-slug"
                required
                className="font-mono text-xs"
                placeholder="auditoria-diaria-containers"
                value={saveSlug}
                onChange={(e) => {
                  setSaveSlugTouched(true)
                  setSaveSlug(e.target.value)
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="save-auto-cat">Categoria</Label>
              <Input
                id="save-auto-cat"
                placeholder="Geral"
                value={saveCategory}
                onChange={(e) => setSaveCategory(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="save-auto-desc">Descrição (opcional)</Label>
              <Textarea
                id="save-auto-desc"
                rows={2}
                placeholder="Resumo do objetivo desta automação..."
                value={saveDescription}
                onChange={(e) => setSaveDescription(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSaveDialogOpen(false)}
                disabled={savingAutomation}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={savingAutomation}>
                {savingAutomation && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Criar Automação
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
