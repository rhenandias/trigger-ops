import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Cloud,
  Download,
  ExternalLink,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react'
import { AiProviderCatalogDialog } from '@/components/ai-provider-catalog-dialog'
import { CliTerminalPanel } from '@/components/cli-terminal-panel'
import { BulkDeleteActionsMenu } from '@/components/bulk-actions-menu'
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from '@/components/data-list-toolbar'
import { LoadingState } from '@/components/loading-state'
import { TablePaginationBar } from '@/components/table-pagination-bar'
import { ViewModeToggle, useViewMode } from '@/components/view-mode-toggle'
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
  CardFooter,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/auth-context'
import {
  usePersistedListFilters,
  usePersistedTablePagination,
} from '@/contexts/list-state-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import {
  ApiProviderIcon,
  getApiProviderCatalogMeta,
  isApiDriver,
} from '@/lib/ai-provider-catalog'
import {
  api,
  type AiModelInfo,
  type AiProviderItem,
  type ApiAiProviderDriver,
  type CliTerminalAction,
} from '@/lib/api'
import { hasActiveFilters } from '@/lib/list-filters'

const EFFORT_OPTIONS = [
  { value: 'low', label: 'Baixo (low) — rápido e econômico' },
  { value: 'medium', label: 'Médio (medium) — equilibrado' },
  { value: 'high', label: 'Alto (high) — raciocínio aprofundado' },
  { value: 'xhigh', label: 'Muito Alto (xhigh) — análises complexas' },
  { value: 'max', label: 'Máximo (max) — profundidade máxima' },
]

type ProviderModalTab = 'setup' | 'config' | 'test'

function slugifyInput(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

function renderProviderStatusBadge(provider: AiProviderItem) {
  const st = provider.status
  const apiMode = isApiDriver(provider.driver, provider.connectionType)

  if (apiMode) {
    if (!provider.hasApiKey) {
      return (
        <Badge variant="outline" className="gap-1 text-muted-foreground">
          <XCircle className="size-3" aria-hidden="true" /> Sem chave
        </Badge>
      )
    }
    if (!st?.authenticated) {
      return (
        <Badge variant="secondary" className="gap-1 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="size-3" aria-hidden="true" /> Chave inválida
        </Badge>
      )
    }
    return (
      <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="size-3" aria-hidden="true" /> Conectado
      </Badge>
    )
  }

  if (!st || !st.installed) {
    return (
      <Badge variant="outline" className="gap-1 text-muted-foreground">
        <XCircle className="size-3" aria-hidden="true" /> Não instalado
      </Badge>
    )
  }
  if (!st.authenticated) {
    return (
      <Badge variant="secondary" className="gap-1 text-amber-700 dark:text-amber-400">
        <AlertTriangle className="size-3" aria-hidden="true" /> Não autenticado
      </Badge>
    )
  }
  return (
    <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="size-3" aria-hidden="true" /> Autenticado
    </Badge>
  )
}

export function ProvidersPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const canTest = user?.role === 'ADMIN' || user?.role === 'OPERATOR'

  const [cliProviders, setCliProviders] = useState<AiProviderItem[]>([])
  const [cliTotal, setCliTotal] = useState(0)
  const [cliTotalPages, setCliTotalPages] = useState(1)

  const [apiProviders, setApiProviders] = useState<AiProviderItem[]>([])
  const [apiTotal, setApiTotal] = useState(0)
  const [apiTotalPages, setApiTotalPages] = useState(1)
  const [apiUnfilteredTotal, setApiUnfilteredTotal] = useState(0)

  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [viewMode, setViewMode] = useViewMode('providers', 'table')
  const {
    search,
    setSearch,
    filterValues,
    setFilterValues,
    page: apiPage,
    setPage: setApiPage,
    perPage: apiPerPage,
    setPerPage: setApiPerPage,
  } = usePersistedListFilters('providers')
  const {
    page: cliPage,
    setPage: setCliPage,
    perPage: cliPerPage,
    setPerPage: setCliPerPage,
    resetPage: resetCliPage,
  } = usePersistedTablePagination('providers_cli')

  // Catálogo e criação de conector via API
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [createDriver, setCreateDriver] = useState<ApiAiProviderDriver | null>(null)
  const [createName, setCreateName] = useState('')
  const [createSlug, setCreateSlug] = useState('')
  const [createSlugTouched, setCreateSlugTouched] = useState(false)
  const [createApiKey, setCreateApiKey] = useState('')
  const [createBaseUrl, setCreateBaseUrl] = useState('')
  const [createEnableTools, setCreateEnableTools] = useState(true)
  const [createMaxTurns, setCreateMaxTurns] = useState('25')
  const [creatingApi, setCreatingApi] = useState(false)

  // Confirmação de exclusão de conector de API
  const [deleteTarget, setDeleteTarget] = useState<AiProviderItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Modal de configuração, instalação/autenticação e teste
  const [activeProvider, setActiveProvider] = useState<AiProviderItem | null>(null)
  const [modalTab, setModalTab] = useState<ProviderModalTab>('config')
  const [terminalSession, setTerminalSession] = useState<{
    action: CliTerminalAction
    key: number
  } | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  // Campos de conexão API no modal de edição
  const [apiNameInput, setApiNameInput] = useState('')
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [apiBaseUrlInput, setApiBaseUrlInput] = useState('')
  const [savingApiConn, setSavingApiConn] = useState(false)

  const [defaultModel, setDefaultModel] = useState('')
  const [effort, setEffort] = useState('medium')
  const [timeoutSec, setTimeoutSec] = useState('300')
  const [sandbox, setSandbox] = useState(false)
  const [enableTools, setEnableTools] = useState(true)
  const [maxTurns, setMaxTurns] = useState('25')
  const [allowText, setAllowText] = useState('')
  const [denyText, setDenyText] = useState('')
  const [saving, setSaving] = useState(false)
  const [discovering, setDiscovering] = useState(false)

  // Teste rápido dentro do modal
  const [testPrompt, setTestPrompt] = useState(
    'Oi! Responda apenas com "OK" seguido de uma frase curta confirmando que você está operacional.',
  )
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    status?: string
    modelUsed: string
    effortUsed: string
    responseText: string
    durationMs: number
  } | null>(null)

  const loadProviders = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [cliRes, apiRes] = await Promise.all([
        api.listAiProviders({
          connectionType: 'CLI',
          authStatus: filterValues.authStatus || undefined,
          search: search.trim() || undefined,
          page: cliPage,
          perPage: cliPerPage,
        }),
        api.listAiProviders({
          connectionType: 'API',
          authStatus: filterValues.authStatus || undefined,
          search: search.trim() || undefined,
          page: apiPage,
          perPage: apiPerPage,
        }),
      ])
      setCliProviders(cliRes.items)
      setCliTotal(cliRes.total)
      setCliTotalPages(cliRes.totalPages)
      if (cliRes.page !== cliPage) setCliPage(cliRes.page)

      setApiProviders(apiRes.items)
      setApiTotal(apiRes.total)
      setApiTotalPages(apiRes.totalPages)
      setApiUnfilteredTotal(apiRes.unfilteredTotal)
      if (apiRes.page !== apiPage) setApiPage(apiRes.page)

      return [...cliRes.items, ...apiRes.items]
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao carregar provedores.')
      return []
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProviders()
    }, 150)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, filterValues, cliPage, cliPerPage, apiPage, apiPerPage])

  const syncFormWithProvider = (provider: AiProviderItem) => {
    setApiNameInput(provider.name)
    setApiKeyInput('')
    setApiBaseUrlInput(provider.baseUrl || '')
    setDefaultModel(provider.defaultModel || provider.availableModels[0] || '')
    setEffort(String(provider.settings?.effort || 'medium'))
    setTimeoutSec(String(provider.settings?.defaultTimeoutSec ?? 300))
    setSandbox(Boolean(provider.settings?.sandbox))
    setEnableTools(provider.settings?.enableTools !== false)
    setMaxTurns(String(provider.settings?.maxTurns ?? 25))
    setAllowText(
      Array.isArray(provider.settings?.permissionsAllow)
        ? (provider.settings.permissionsAllow as string[]).join('\n')
        : '',
    )
    setDenyText(
      Array.isArray(provider.settings?.permissionsDeny)
        ? (provider.settings.permissionsDeny as string[]).join('\n')
        : '',
    )
  }

  const openProviderModal = (
    provider: AiProviderItem,
    initialTab?: ProviderModalTab,
    autoTerminalAction?: CliTerminalAction,
  ) => {
    const apiMode = isApiDriver(provider.driver, provider.connectionType)
    const resolvedTab: ProviderModalTab =
      initialTab ||
      (apiMode
        ? !provider.status?.authenticated
          ? 'setup'
          : 'config'
        : !provider.status?.installed || !provider.status?.authenticated
          ? 'setup'
          : 'config')

    setActiveProvider(provider)
    setModalTab(resolvedTab)
    syncFormWithProvider(provider)
    setTestResult(null)
    setTerminalSession(
      !apiMode && autoTerminalAction ? { action: autoTerminalAction, key: Date.now() } : null,
    )
  }

  const closeProviderModal = () => {
    setActiveProvider(null)
    setTerminalSession(null)
  }

  const openCreateFromCatalog = (driver: ApiAiProviderDriver) => {
    const meta = getApiProviderCatalogMeta(driver)
    setCatalogOpen(false)
    setCreateDriver(driver)
    setCreateName(meta?.defaultNameExample || '')
    setCreateSlug(slugifyInput(meta?.defaultNameExample || ''))
    setCreateSlugTouched(false)
    setCreateApiKey('')
    setCreateBaseUrl('')
    setCreateEnableTools(true)
    setCreateMaxTurns('25')
  }

  const handleCreateApiProvider = async (e: FormEvent) => {
    e.preventDefault()
    if (!createDriver) return
    if (!createName.trim()) {
      toastError('Informe um nome para identificar esta conexão.')
      return
    }
    if (!createApiKey.trim()) {
      toastError('Informe a chave de API do provedor.')
      return
    }

    setCreatingApi(true)
    try {
      const created = await api.createApiAiProvider({
        name: createName.trim(),
        slug: createSlug.trim() || undefined,
        driver: createDriver,
        apiKey: createApiKey.trim(),
        baseUrl: createBaseUrl.trim() || undefined,
        settings: {
          effort: 'medium',
          defaultTimeoutSec: 300,
          enableTools: createEnableTools,
          maxTurns: Math.max(1, Math.min(100, parseInt(createMaxTurns, 10) || 25)),
        },
      })
      await loadProviders(true)
      setCreateDriver(null)
      openProviderModal(created, created.status?.authenticated ? 'config' : 'setup')
      if (created.status?.authenticated) {
        toastSuccess(
          `Conexão criada e validada com sucesso (${created.availableModels.length} modelos descobertos).`,
        )
      } else {
        toastError(
          created.status?.details || 'Conexão criada, mas a chave não pôde ser validada.',
        )
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao criar provedor de API.')
    } finally {
      setCreatingApi(false)
    }
  }

  const handleSaveApiConnection = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeProvider) return
    setSavingApiConn(true)
    try {
      const payload: Record<string, unknown> = {
        name: apiNameInput.trim() || activeProvider.name,
        baseUrl: apiBaseUrlInput.trim(),
      }
      if (apiKeyInput.trim()) {
        payload.apiKey = apiKeyInput.trim()
      }
      const updated = await api.updateAiProvider(activeProvider.slug, payload)
      setActiveProvider(updated)
      syncFormWithProvider(updated)
      await loadProviders(true)
      if (updated.status?.authenticated) {
        toastSuccess('Conexão atualizada e chave validada com sucesso.')
      } else {
        toastError(
          updated.status?.details || 'Configuração salva, mas a validação da chave falhou.',
        )
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao atualizar conexão de API.')
    } finally {
      setSavingApiConn(false)
    }
  }

  const handleConfirmDeleteApiProvider = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deleteAiProvider(deleteTarget.slug)
      removeSelected(deleteTarget.id)
      if (activeProvider?.slug === deleteTarget.slug) {
        closeProviderModal()
      }
      setDeleteTarget(null)
      await loadProviders(true)
      toastSuccess('Provedor removido com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao excluir provedor de API.')
    } finally {
      setDeleting(false)
    }
  }

  const handleBulkDeleteApiProviders = async () => {
    if (selectedIds.length === 0) return
    const targetIds = [...selectedIds]
    const providerMap = new Map(apiProviders.map((p) => [p.id, p]))
    const targets = targetIds
      .map((id) => providerMap.get(id))
      .filter((p): p is AiProviderItem => Boolean(p))

    if (targets.length === 0) {
      clearSelection()
      return
    }

    const results = await Promise.allSettled(
      targets.map((p) => api.deleteAiProvider(p.slug)),
    )
    const succeeded = targets.filter(
      (_, idx) => results[idx].status === 'fulfilled',
    )
    const failedCount = targets.length - succeeded.length

    if (succeeded.length > 0) {
      const succeededIds = succeeded.map((p) => p.id)
      const succeededSlugs = new Set(succeeded.map((p) => p.slug))
      removeManySelected(succeededIds)
      if (activeProvider && succeededSlugs.has(activeProvider.slug)) {
        closeProviderModal()
      }
      await loadProviders(true)
    }

    if (failedCount === 0) {
      toastSuccess(
        succeeded.length === 1
          ? '1 provedor de API excluído com sucesso.'
          : `${succeeded.length} provedores de API excluídos com sucesso.`,
      )
    } else {
      toastError(
        `Não foi possível excluir ${failedCount} de ${targets.length} provedor(es) de API.`,
      )
    }
  }

  const handleScanEnvironment = async () => {
    setScanning(true)
    try {
      const scanRes = await api.scanAiProviders()
      await loadProviders(true)
      if (activeProvider) {
        const refreshed = scanRes.items.find((p) => p.slug === activeProvider.slug)
        if (refreshed) {
          setActiveProvider(refreshed)
        }
      }
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao verificar o ambiente.')
    } finally {
      setScanning(false)
    }
  }

  const startCliAction = (action: CliTerminalAction) => {
    setModalTab('setup')
    setTerminalSession({ action, key: Date.now() })
  }

  const handleTerminalComplete = async (exitCode: number) => {
    const list = await loadProviders(true)
    if (!activeProvider) return
    const refreshed = list.find((p) => p.slug === activeProvider.slug)
    if (refreshed) {
      setActiveProvider(refreshed)
      if (refreshed.defaultModel) {
        setDefaultModel(refreshed.defaultModel)
      }
    }

    if (exitCode === 0) {
      const currentAction = terminalSession?.action
      if (currentAction === 'install') {
        toastSuccess(
          'CLI instalado com sucesso. Agora clique em "Autenticar conta" para conectar suas credenciais.',
        )
      } else if (currentAction === 'update') {
        toastSuccess('CLI atualizado com sucesso.')
      } else if (currentAction === 'login') {
        toastSuccess('Autenticação concluída e catálogo de modelos atualizado.')
      }
    }
  }

  const handleLogoutProvider = async () => {
    if (!activeProvider) return
    setLoggingOut(true)
    setTerminalSession(null)
    try {
      const updated = await api.logoutAiProvider(activeProvider.slug)
      setActiveProvider(updated)
      syncFormWithProvider(updated)
      await loadProviders(true)
      toastSuccess(
        isApiDriver(activeProvider.driver, activeProvider.connectionType)
          ? 'Chave de API removida desta conexão.'
          : 'Sessão desconectada do ambiente.',
      )
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao desconectar provedor.')
    } finally {
      setLoggingOut(false)
    }
  }

  const handleDiscoverModels = async () => {
    if (!activeProvider) return
    setDiscovering(true)
    try {
      const res = await api.discoverAiModels(activeProvider.slug)
      const list = await loadProviders(true)
      const refreshed = list.find((p) => p.slug === activeProvider.slug)
      if (refreshed) {
        setActiveProvider(refreshed)
        if (!defaultModel || !refreshed.availableModels.includes(defaultModel)) {
          setDefaultModel(refreshed.defaultModel || refreshed.availableModels[0] || '')
        }
      }
      toastSuccess(
        res.discoveredLive
          ? `${res.models.length} modelos atualizados com sucesso.`
          : 'Lista padrão mantida.',
      )
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao descobrir modelos.')
    } finally {
      setDiscovering(false)
    }
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeProvider) return
    setSaving(true)
    try {
      const apiMode = isApiDriver(activeProvider.driver, activeProvider.connectionType)
      const settingsPayload: Record<string, unknown> = {
        effort,
        defaultTimeoutSec: parseInt(timeoutSec, 10) || 300,
      }

      if (apiMode) {
        settingsPayload.enableTools = enableTools
        settingsPayload.maxTurns = Math.max(1, Math.min(100, parseInt(maxTurns, 10) || 25))
      } else {
        const permissionsAllow = allowText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
        const permissionsDeny = denyText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
        settingsPayload.sandbox = sandbox
        settingsPayload.permissionsAllow = permissionsAllow
        settingsPayload.permissionsDeny = permissionsDeny
      }

      await api.updateAiProvider(activeProvider.slug, {
        defaultModel,
        settings: settingsPayload,
      })
      const list = await loadProviders(true)
      const refreshed = list.find((p) => p.slug === activeProvider.slug)
      if (refreshed) setActiveProvider(refreshed)
      toastSuccess('Configurações salvas com sucesso.')
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao salvar configurações.')
    } finally {
      setSaving(false)
    }
  }

  const handleTestAgent = async () => {
    if (!activeProvider) return
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testAiProvider(activeProvider.slug, {
        prompt: testPrompt,
        model: defaultModel || undefined,
        effort,
      })
      setTestResult(res)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao testar agente.')
    } finally {
      setTesting(false)
    }
  }

  const activeIsApi = activeProvider
    ? isApiDriver(activeProvider.driver, activeProvider.connectionType)
    : false
  const activeApiMeta = activeProvider ? getApiProviderCatalogMeta(activeProvider.driver) : null
  const createMeta = createDriver ? getApiProviderCatalogMeta(createDriver) : null

  const modelCatalog: AiModelInfo[] = activeProvider
    ? activeProvider.modelCatalog && activeProvider.modelCatalog.length > 0
      ? activeProvider.modelCatalog
      : (activeProvider.availableModels || []).map((slug) => ({
          slug,
          displayName: slug,
        }))
    : []

  const selectedModelInfo = modelCatalog.find((m) => m.slug === defaultModel)

  const effortOptionsForModel =
    selectedModelInfo?.supportedEfforts && selectedModelInfo.supportedEfforts.length > 0
      ? selectedModelInfo.supportedEfforts.map((lvl) => ({
          value: lvl.effort,
          label: lvl.description ? `${lvl.effort} — ${lvl.description}` : lvl.effort,
        }))
      : EFFORT_OPTIONS

  const handleSelectModel = (nextSlug: string) => {
    setDefaultModel(nextSlug)
    const info = modelCatalog.find((m) => m.slug === nextSlug)
    if (info?.supportedEfforts && info.supportedEfforts.length > 0) {
      const supported = info.supportedEfforts.map((l) => l.effort)
      if (!supported.includes(effort)) {
        setEffort(info.defaultEffort || supported[0])
      }
    }
  }

  const renderQuickActionButtons = (p: AiProviderItem) => {
    const apiMode = isApiDriver(p.driver, p.connectionType)
    const installed = Boolean(p.status?.installed)
    const authenticated = Boolean(p.status?.authenticated)

    return (
      <div className="flex items-center justify-end gap-1.5">
        {!apiMode && isAdmin && !installed && (
          <Button
            size="sm"
            variant="outline"
            aria-label={`Instalar ${p.name}`}
            onClick={() => openProviderModal(p, 'setup', 'install')}
          >
            <Download className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            Instalar
          </Button>
        )}

        {!apiMode && isAdmin && installed && !authenticated && (
          <Button
            size="sm"
            variant="outline"
            aria-label={`Autenticar ${p.name}`}
            onClick={() => openProviderModal(p, 'setup', 'login')}
          >
            <KeyRound className="mr-1.5 size-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            Autenticar
          </Button>
        )}

        {(apiMode ? authenticated : installed && authenticated) && (
          <Button
            size="sm"
            variant="outline"
            disabled={!canTest}
            aria-label={`Testar ${p.name}`}
            onClick={() => openProviderModal(p, 'test')}
          >
            <Play className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            Testar
          </Button>
        )}

        <Button
          size="sm"
          aria-label={`Configurar ${p.name}`}
          onClick={() => openProviderModal(p)}
        >
          Configurar
        </Button>

        {apiMode && isAdmin && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Excluir ${p.name}`}
            title={`Excluir ${p.name}`}
            onClick={() => setDeleteTarget(p)}
          >
            <Trash2 className="size-4 text-destructive" aria-hidden="true" />
          </Button>
        )}
      </div>
    )
  }

  const filterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: 'authStatus',
        label: 'Status',
        allLabel: 'Todos os status',
        options: [
          { value: 'AUTHENTICATED', label: 'Conectado / Autenticado' },
          { value: 'UNAUTHENTICATED', label: 'Não autenticado / Chave inválida' },
          { value: 'NOT_INSTALLED', label: 'Não instalado / Sem chave' },
        ],
      },
    ],
    [],
  )

  const filteredCliProviders = cliProviders
  const filteredApiProviders = apiProviders

  const isFiltering = Boolean(search.trim() || hasActiveFilters(filterValues))
  const visibleApiIds = useMemo(
    () => filteredApiProviders.map((p) => p.id),
    [filteredApiProviders],
  )
  const {
    selectedIds,
    selectedCount,
    isSelected,
    toggleOne,
    toggleAllVisible,
    allVisibleSelected,
    someVisibleSelected,
    removeSelected,
    removeManySelected,
    clearSelection,
  } = useRowSelection(visibleApiIds, 'providers')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Provedores de IA</h1>
          <p className="text-sm text-muted-foreground">
            Gerencie agentes binários instalados localmente (CLI) e conectores diretos via chave de API (Gemini, Claude e OpenAI).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          <Button variant="outline" size="sm" disabled={scanning} onClick={handleScanEnvironment}>
            {scanning ? (
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="mr-2 size-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            )}
            {scanning ? 'Verificando...' : 'Verificar Ambiente'}
          </Button>
          {isAdmin && (
            <Button size="sm" onClick={() => setCatalogOpen(true)}>
              <Plus className="mr-2 size-4" aria-hidden="true" />
              Adicionar provedor de API
            </Button>
          )}
        </div>
      </div>

      <DataListToolbar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val)
          resetCliPage()
        }}
        searchPlaceholder="Buscar por nome, slug, provedor ou modelo..."
        filters={filterDefinitions}
        filterValues={filterValues}
        onFilterValuesChange={(vals) => {
          setFilterValues(vals)
          resetCliPage()
        }}
        selectedCount={selectedCount}
        onClearSelection={clearSelection}
        toolbarActions={
          isAdmin ? (
            <BulkDeleteActionsMenu
              selectedCount={selectedCount}
              singularLabel="provedor de API"
              pluralLabel="provedores de API"
              gender="m"
              confirmDescription={
                selectedCount === 1
                  ? 'A conexão selecionada será removida permanentemente. Automações vinculadas a este provedor ficarão sem provedor até serem atualizadas.'
                  : `As ${selectedCount} conexões selecionadas serão removidas permanentemente. Automações vinculadas a estes provedores ficarão sem provedor até serem atualizadas.`
              }
              onConfirmDelete={handleBulkDeleteApiProviders}
            />
          ) : undefined
        }
      />

      {/* BLOCO 1: AGENTES BINÁRIOS (CLI) */}
      {viewMode === 'table' ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Terminal className="size-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <CardTitle className="text-base">
                Agentes Binários — CLI ({cliTotal.toLocaleString('pt-BR')})
              </CardTitle>
            </div>
            <CardDescription>
              CLIs oficiais instalados no ambiente da aplicação e autenticados via terminal interativo (agy, Claude Code e Codex).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provedor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Versão / Binário</TableHead>
                  <TableHead>Modelo padrão</TableHead>
                  <TableHead>Esforço</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <LoadingState compact />
                    </TableCell>
                  </TableRow>
                ) : filteredCliProviders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      {isFiltering
                        ? 'Nenhum agente binário encontrado para a busca ou filtros aplicados.'
                        : 'Nenhum agente binário disponível.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredCliProviders.map((p) => (
                    <TableRow
                      key={p.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => openProviderModal(p)}
                    >
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2.5">
                          <ApiProviderIcon
                            driver={p.driver}
                            className="size-4"
                            wrapperClassName="size-8 rounded-lg"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span>{p.name}</span>
                              <Badge variant="outline" className="text-[10px] font-normal">
                                CLI
                              </Badge>
                            </div>
                            <div className="font-mono text-xs font-normal text-muted-foreground">
                              {p.slug}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{renderProviderStatusBadge(p)}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {p.status?.version || p.status?.binaryPath || '—'}
                      </TableCell>
                      <TableCell className="text-xs">{p.defaultModel || '—'}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{String(p.settings?.effort || 'medium')}</Badge>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        {renderQuickActionButtons(p)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            <TablePaginationBar
              total={cliTotal}
              page={cliPage}
              perPage={cliPerPage}
              totalPages={cliTotalPages}
              onPageChange={setCliPage}
              onPerPageChange={setCliPerPage}
              disabled={loading}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Terminal className="size-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold">
                Agentes Binários — CLI ({cliTotal.toLocaleString('pt-BR')})
              </h2>
              <p className="text-xs text-muted-foreground">
                CLIs instalados no servidor e autenticados via terminal interativo.
              </p>
            </div>
          </div>

          {loading ? (
            <LoadingState />
          ) : filteredCliProviders.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                {isFiltering
                  ? 'Nenhum agente binário encontrado para a busca ou filtros aplicados.'
                  : 'Nenhum agente binário disponível.'}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredCliProviders.map((p) => (
                <Card
                  key={p.id}
                  className="flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30"
                  onClick={() => openProviderModal(p)}
                >
                  <CardHeader className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <ApiProviderIcon
                          driver={p.driver}
                          className="size-4"
                          wrapperClassName="size-9 rounded-lg"
                        />
                        <div className="space-y-0.5">
                          <CardTitle className="text-base">{p.name}</CardTitle>
                          <div className="font-mono text-xs text-muted-foreground">{p.slug}</div>
                        </div>
                      </div>
                      {renderProviderStatusBadge(p)}
                    </div>
                    <CardDescription className="flex items-center gap-1.5 font-mono text-xs">
                      <Terminal className="size-3.5" aria-hidden="true" />
                      {p.status?.version || p.status?.binaryPath || 'CLI não instalado'}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-2 text-xs text-muted-foreground">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="outline">Modelo: {p.defaultModel || 'padrão'}</Badge>
                      <Badge variant="secondary">Esforço: {String(p.settings?.effort || 'medium')}</Badge>
                    </div>
                  </CardContent>

                  <CardFooter
                    className="flex items-center justify-end gap-2 border-t pt-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderQuickActionButtons(p)}
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}

          {filteredCliProviders.length > 0 && (
            <TablePaginationBar
              total={cliTotal}
              page={cliPage}
              perPage={cliPerPage}
              totalPages={cliTotalPages}
              onPageChange={setCliPage}
              onPerPageChange={setCliPerPage}
              disabled={loading}
            />
          )}
        </div>
      )}

      {/* BLOCO 2: AGENTES VIA API (CHAVE DE API) */}
      {viewMode === 'table' ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Cloud className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <CardTitle className="text-base">
                  Agentes via API — Chave de API ({apiTotal.toLocaleString('pt-BR')})
                </CardTitle>
              </div>
              <CardDescription>
                Conexões diretas via chave de API sem instalação de binários. Cadastre quantas conexões precisar por projeto ou provedor (Google Gemini, Anthropic Claude e OpenAI).
              </CardDescription>
            </div>

            {isAdmin && (
              <Button size="sm" variant="outline" onClick={() => setCatalogOpen(true)}>
                <Plus className="mr-1.5 size-4" aria-hidden="true" />
                Adicionar provedor de API
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {loading ? (
              <LoadingState compact />
            ) : apiUnfilteredTotal === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 px-6 py-10 text-center">
                <KeyRound className="mb-3 size-8 text-muted-foreground/60" aria-hidden="true" />
                <p className="text-sm font-medium">Nenhum provedor via API cadastrado</p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Adicione chaves de API do Google Gemini, Anthropic Claude ou OpenAI para usá-las nas suas automações com execução agêntica nativa.
                </p>
                {isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    className="mt-4"
                    onClick={() => setCatalogOpen(true)}
                  >
                    <Plus className="mr-2 size-4" aria-hidden="true" />
                    Abrir catálogo de provedores de API
                  </Button>
                )}
              </div>
            ) : (
              <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allVisibleSelected}
                        indeterminate={someVisibleSelected}
                        onCheckedChange={() => toggleAllVisible()}
                        disabled={loading || filteredApiProviders.length === 0}
                        aria-label="Selecionar todos os provedores via API listados"
                      />
                    </TableHead>
                    <TableHead>Conexão</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Provedor / Chave</TableHead>
                    <TableHead>Modelo padrão</TableHead>
                    <TableHead>Esforço</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredApiProviders.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                        Nenhum provedor via API encontrado para a busca ou filtros aplicados.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredApiProviders.map((p) => {
                      const meta = getApiProviderCatalogMeta(p.driver)
                      return (
                        <TableRow
                          key={p.id}
                          data-state={isSelected(p.id) ? 'selected' : undefined}
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => openProviderModal(p)}
                        >
                          <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={isSelected(p.id)}
                              onCheckedChange={(checked) => toggleOne(p.id, Boolean(checked))}
                              aria-label={`Selecionar provedor ${p.name}`}
                            />
                          </TableCell>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-2.5">
                              <ApiProviderIcon
                                driver={p.driver}
                                className="size-4"
                                wrapperClassName="size-8 rounded-lg"
                              />
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span>{p.name}</span>
                                  <Badge variant="secondary" className="text-[10px] font-normal">
                                    API
                                  </Badge>
                                </div>
                                <div className="font-mono text-xs font-normal text-muted-foreground">
                                  {p.slug}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>{renderProviderStatusBadge(p)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            <div>{meta?.shortLabel || p.driver}</div>
                            <div className="font-mono text-[11px]">
                              {p.apiKeyHint || 'Sem chave'}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">{p.defaultModel || '—'}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{String(p.settings?.effort || 'medium')}</Badge>
                          </TableCell>
                          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                            {renderQuickActionButtons(p)}
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>

              <TablePaginationBar
                total={apiTotal}
                page={apiPage}
                perPage={apiPerPage}
                totalPages={apiTotalPages}
                onPageChange={setApiPage}
                onPerPageChange={setApiPerPage}
                disabled={loading}
              />
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold">
                  Agentes via API — Chave de API ({apiTotal.toLocaleString('pt-BR')})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Conexões diretas por chave de API (Google Gemini, Anthropic Claude e OpenAI).
                </p>
              </div>
            </div>
            {isAdmin && (
              <Button size="sm" variant="outline" onClick={() => setCatalogOpen(true)}>
                <Plus className="mr-1.5 size-4" aria-hidden="true" />
                Adicionar provedor de API
              </Button>
            )}
          </div>

          {loading ? (
            <LoadingState />
          ) : apiUnfilteredTotal === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                <KeyRound className="mb-3 size-8 text-muted-foreground/60" aria-hidden="true" />
                <p className="text-sm font-medium">Nenhum provedor via API cadastrado</p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Cadastre conexões de Google Gemini, Anthropic Claude ou OpenAI para usá-las nas suas automações.
                </p>
                {isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    className="mt-4"
                    onClick={() => setCatalogOpen(true)}
                  >
                    <Plus className="mr-2 size-4" aria-hidden="true" />
                    Abrir catálogo de provedores de API
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : filteredApiProviders.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                Nenhum provedor via API encontrado para a busca ou filtros aplicados.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredApiProviders.map((p) => {
                const meta = getApiProviderCatalogMeta(p.driver)
                return (
                  <Card
                    key={p.id}
                    className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                      isSelected(p.id) ? 'ring-2 ring-primary/40' : ''
                    }`}
                    onClick={() => openProviderModal(p)}
                  >
                    <CardHeader className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={isSelected(p.id)}
                              onCheckedChange={(checked) => toggleOne(p.id, Boolean(checked))}
                              aria-label={`Selecionar provedor ${p.name}`}
                            />
                          </div>
                          <ApiProviderIcon
                            driver={p.driver}
                            className="size-4"
                            wrapperClassName="size-9 rounded-lg"
                          />
                          <div className="space-y-0.5">
                            <CardTitle className="text-base">{p.name}</CardTitle>
                            <div className="font-mono text-xs text-muted-foreground">{p.slug}</div>
                          </div>
                        </div>
                        {renderProviderStatusBadge(p)}
                      </div>
                      <CardDescription className="flex items-center gap-1.5 font-mono text-xs">
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        {meta?.shortLabel || p.driver} · {p.apiKeyHint || 'Sem chave'}
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-2 text-xs text-muted-foreground">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="outline">Modelo: {p.defaultModel || 'padrão'}</Badge>
                        <Badge variant="secondary">
                          Esforço: {String(p.settings?.effort || 'medium')}
                        </Badge>
                        <Badge variant="outline">
                          {p.settings?.enableTools !== false ? 'Ferramentas ativas' : 'Apenas texto'}
                        </Badge>
                      </div>
                    </CardContent>

                    <CardFooter
                      className="flex items-center justify-end gap-2 border-t pt-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {renderQuickActionButtons(p)}
                    </CardFooter>
                  </Card>
                )
              })}
            </div>
          )}

          {filteredApiProviders.length > 0 && (
            <TablePaginationBar
              total={apiTotal}
              page={apiPage}
              perPage={apiPerPage}
              totalPages={apiTotalPages}
              onPageChange={setApiPage}
              onPerPageChange={setApiPerPage}
              disabled={loading}
            />
          )}
        </div>
      )}

      {/* Catálogo intermediário de provedores de API */}
      <AiProviderCatalogDialog
        open={catalogOpen}
        onOpenChange={setCatalogOpen}
        selectedDriver={createDriver}
        onSelectDriver={openCreateFromCatalog}
      />

      {/* Modal de criação de conector via API */}
      <Dialog
        open={Boolean(createDriver)}
        onOpenChange={(open) => {
          if (!open) setCreateDriver(null)
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {createDriver && createMeta && (
            <>
              <DialogHeader>
                <div className="flex items-start justify-between gap-3 pr-6">
                  <div className="flex items-center gap-3">
                    <ApiProviderIcon
                      driver={createDriver}
                      className="size-5"
                      wrapperClassName="size-10 rounded-xl"
                    />
                    <div>
                      <DialogTitle>Novo conector — {createMeta.shortLabel}</DialogTitle>
                      <DialogDescription className="mt-0.5">
                        Cadastre uma chave de API para criar um provedor reutilizável nas automações.
                      </DialogDescription>
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                <a
                  href={createMeta.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  <span>{createMeta.docsLabel}</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setCreateDriver(null)
                    setCatalogOpen(true)
                  }}
                >
                  <LayoutGrid className="mr-1.5 size-3.5" aria-hidden="true" />
                  Trocar provedor
                </Button>
              </div>

              <form onSubmit={handleCreateApiProvider} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="create-api-name">
                      Nome da conexão <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="create-api-name"
                      value={createName}
                      onChange={(e) => {
                        const val = e.target.value
                        setCreateName(val)
                        if (!createSlugTouched) {
                          setCreateSlug(slugifyInput(val))
                        }
                      }}
                      placeholder={createMeta.defaultNameExample}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="create-api-slug">Slug único</Label>
                    <Input
                      id="create-api-slug"
                      value={createSlug}
                      onChange={(e) => {
                        setCreateSlugTouched(true)
                        setCreateSlug(e.target.value)
                      }}
                      placeholder="openai-projeto-a"
                      className="font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="create-api-key">
                    Chave de API <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="create-api-key"
                    type="password"
                    autoComplete="off"
                    value={createApiKey}
                    onChange={(e) => setCreateApiKey(e.target.value)}
                    placeholder={createMeta.apiKeyPlaceholder}
                    className="font-mono text-xs"
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Armazenada criptografada em banco (AES-256-GCM) e nunca exposta no ambiente shell das automações.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="create-api-base-url">Base URL customizada (opcional)</Label>
                  <Input
                    id="create-api-base-url"
                    type="url"
                    value={createBaseUrl}
                    onChange={(e) => setCreateBaseUrl(e.target.value)}
                    placeholder={createMeta.baseUrlPlaceholder}
                    className="font-mono text-xs"
                  />
                </div>

                <Separator />

                <div className="grid items-center gap-4 sm:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <Switch
                      id="create-enable-tools"
                      checked={createEnableTools}
                      onCheckedChange={setCreateEnableTools}
                    />
                    <Label htmlFor="create-enable-tools" className="text-xs">
                      Habilitar ferramentas locais (shell e arquivos)
                    </Label>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="create-max-turns" className="text-xs">
                      Máximo de turnos agênticos
                    </Label>
                    <Input
                      id="create-max-turns"
                      type="number"
                      min={1}
                      max={100}
                      value={createMaxTurns}
                      onChange={(e) => setCreateMaxTurns(e.target.value)}
                      disabled={!createEnableTools}
                    />
                  </div>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreateDriver(null)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={creatingApi}>
                    {creatingApi ? (
                      <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="mr-2 size-4" aria-hidden="true" />
                    )}
                    {creatingApi ? 'Validando chave...' : 'Criar e validar chave'}
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal de Instalação/Conexão, Configurações e Teste */}
      <Dialog
        open={Boolean(activeProvider)}
        onOpenChange={(open) => {
          if (!open) closeProviderModal()
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {activeProvider && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between gap-2 pr-6">
                  <div className="flex items-center gap-2.5">
                    <ApiProviderIcon
                      driver={activeProvider.driver}
                      className="size-4"
                      wrapperClassName="size-8 rounded-lg"
                    />
                    <div>
                      <DialogTitle>{activeProvider.name}</DialogTitle>
                    </div>
                  </div>
                  {renderProviderStatusBadge(activeProvider)}
                </div>
                <DialogDescription className="font-mono text-xs">
                  {activeIsApi
                    ? `${activeApiMeta?.label || activeProvider.driver} · ${activeProvider.apiKeyHint || 'Sem chave configurada'}`
                    : activeProvider.status?.binaryPath
                      ? `${activeProvider.status.binaryPath}${activeProvider.status.version ? ` · ${activeProvider.status.version}` : ''}`
                      : 'Binário ainda não instalado no ambiente'}
                </DialogDescription>
              </DialogHeader>

              <Tabs
                value={modalTab}
                onValueChange={(v) => setModalTab(v as ProviderModalTab)}
                className="space-y-4"
              >
                <TabsList className="w-full md:grid md:grid-cols-3">
                  <TabsTrigger value="setup">
                    {activeIsApi ? 'Conexão & Chave' : 'Instalação & Conta'}
                  </TabsTrigger>
                  <TabsTrigger value="config">Configurações</TabsTrigger>
                  <TabsTrigger value="test">Testar Agente</TabsTrigger>
                </TabsList>

                <TabsContent value="setup" className="space-y-4">
                  {activeProvider.status?.details && (
                    <div className="rounded-md border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                      {activeProvider.status.details}
                    </div>
                  )}

                  {activeIsApi ? (
                    isAdmin ? (
                      <form onSubmit={handleSaveApiConnection} className="space-y-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="edit-api-name">Nome da conexão</Label>
                          <Input
                            id="edit-api-name"
                            value={apiNameInput}
                            onChange={(e) => setApiNameInput(e.target.value)}
                            required
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Label htmlFor="edit-api-key">Chave de API</Label>
                            {activeApiMeta?.docsUrl && (
                              <a
                                href={activeApiMeta.docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                              >
                                <span>{activeApiMeta.docsLabel}</span>
                                <ExternalLink className="size-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                          <Input
                            id="edit-api-key"
                            type="password"
                            autoComplete="off"
                            value={apiKeyInput}
                            onChange={(e) => setApiKeyInput(e.target.value)}
                            placeholder={
                              activeProvider.hasApiKey
                                ? `Chave atual: ${activeProvider.apiKeyHint} (deixe vazio para manter)`
                                : activeApiMeta?.apiKeyPlaceholder || 'Cole a chave de API...'
                            }
                            className="font-mono text-xs"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="edit-api-base-url">Base URL customizada (opcional)</Label>
                          <Input
                            id="edit-api-base-url"
                            type="url"
                            value={apiBaseUrlInput}
                            onChange={(e) => setApiBaseUrlInput(e.target.value)}
                            placeholder={activeApiMeta?.baseUrlPlaceholder || 'https://...'}
                            className="font-mono text-xs"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {activeProvider.hasApiKey && (
                              <AlertDialog>
                                <AlertDialogTrigger
                                  render={
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={loggingOut}
                                    >
                                      {loggingOut ? (
                                        <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                                      ) : (
                                        <LogOut className="mr-2 size-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                                      )}
                                      Remover chave
                                    </Button>
                                  }
                                />
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Remover chave de API?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      A chave de API configurada em{' '}
                                      <strong>{activeProvider.name}</strong> será removida do cofre.
                                      Automações vinculadas a este provedor ficarão impedidas de
                                      executar até que uma nova chave seja informada.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction onClick={handleLogoutProvider}>
                                      Remover chave
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDeleteTarget(activeProvider)}
                            >
                              <Trash2 className="mr-2 size-4" aria-hidden="true" />
                              Excluir conexão
                            </Button>
                          </div>

                          <Button type="submit" size="sm" disabled={savingApiConn}>
                            {savingApiConn ? (
                              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Save className="mr-2 size-4" aria-hidden="true" />
                            )}
                            {savingApiConn ? 'Validando...' : 'Salvar e validar chave'}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        Apenas administradores podem gerenciar chaves de API dos provedores.
                      </p>
                    )
                  ) : isAdmin ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        {!activeProvider.status?.installed ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => startCliAction('install')}
                          >
                            <Download className="mr-2 size-4" aria-hidden="true" />
                            Instalar CLI agora
                          </Button>
                        ) : (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant={activeProvider.status.authenticated ? 'outline' : 'default'}
                              onClick={() => startCliAction('login')}
                            >
                              <KeyRound className="mr-2 size-4" aria-hidden="true" />
                              {activeProvider.status.authenticated
                                ? 'Reautenticar / Trocar conta'
                                : 'Autenticar conta'}
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => startCliAction('update')}
                            >
                              <ArrowUpCircle className="mr-2 size-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                              Atualizar CLI
                            </Button>

                            {activeProvider.status.authenticated && (
                              <AlertDialog>
                                <AlertDialogTrigger
                                  render={
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={loggingOut}
                                    >
                                      {loggingOut ? (
                                        <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                                      ) : (
                                        <LogOut className="mr-2 size-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                                      )}
                                      Desconectar
                                    </Button>
                                  }
                                />
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>
                                      Desconectar sessão de {activeProvider.name}?
                                    </AlertDialogTitle>
                                    <AlertDialogDescription>
                                      A sessão autenticada deste CLI será removida do ambiente.
                                      Automações vinculadas a este provedor precisarão de nova
                                      autenticação para executar.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel autoFocus>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction onClick={handleLogoutProvider}>
                                      Desconectar
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            )}
                          </>
                        )}
                      </div>

                      {terminalSession && (
                        <CliTerminalPanel
                          providerSlug={activeProvider.slug}
                          action={terminalSession.action}
                          sessionKey={terminalSession.key}
                          onSessionComplete={handleTerminalComplete}
                        />
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Apenas administradores podem instalar, atualizar ou autenticar CLIs no ambiente.
                    </p>
                  )}
                </TabsContent>

                <TabsContent value="config" className="space-y-4">
                  <form onSubmit={handleSave} className="space-y-4">
                    <div className="grid items-start gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <div className="flex min-h-6 items-center justify-between">
                          <Label>Modelo padrão</Label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs"
                            disabled={
                              discovering ||
                              (activeIsApi
                                ? !activeProvider.hasApiKey
                                : !activeProvider.status?.installed)
                            }
                            onClick={handleDiscoverModels}
                          >
                            <Sparkles className="mr-1 size-3 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                            {discovering ? 'Buscando...' : 'Atualizar'}
                          </Button>
                        </div>
                        <Select
                          value={defaultModel}
                          onValueChange={(val) => {
                            if (val) handleSelectModel(val)
                          }}
                          disabled={!isAdmin}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Selecione um modelo...">
                              {selectedModelInfo?.displayName || defaultModel}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {modelCatalog.map((m) => (
                              <SelectItem key={m.slug} value={m.slug}>
                                {m.displayName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {selectedModelInfo?.description && (
                          <p className="text-xs text-muted-foreground">
                            {selectedModelInfo.description}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex min-h-6 items-center">
                          <Label>Nível de esforço (Effort)</Label>
                        </div>
                        <Select
                          value={effort}
                          onValueChange={(val) => {
                            if (val) setEffort(val)
                          }}
                          disabled={!isAdmin}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>{effort}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {effortOptionsForModel.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="modal-timeout">Timeout padrão (segundos)</Label>
                        <Input
                          id="modal-timeout"
                          type="number"
                          min={10}
                          max={3600}
                          value={timeoutSec}
                          onChange={(e) => setTimeoutSec(e.target.value)}
                          disabled={!isAdmin}
                        />
                      </div>

                      {activeIsApi && (
                        <div className="space-y-1.5">
                          <Label htmlFor="modal-max-turns">Máximo de turnos agênticos</Label>
                          <Input
                            id="modal-max-turns"
                            type="number"
                            min={1}
                            max={100}
                            value={maxTurns}
                            onChange={(e) => setMaxTurns(e.target.value)}
                            disabled={!isAdmin || !enableTools}
                          />
                        </div>
                      )}

                      {activeProvider.driver === 'AGY_CLI' && (
                        <div className="flex items-end gap-2 pb-2">
                          <Switch
                            id="modal-sandbox"
                            checked={sandbox}
                            onCheckedChange={setSandbox}
                            disabled={!isAdmin}
                          />
                          <Label htmlFor="modal-sandbox">Executar com --sandbox</Label>
                        </div>
                      )}
                    </div>

                    {activeIsApi && (
                      <div className="rounded-lg border bg-muted/30 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 text-sm font-medium">
                              <Wrench className="size-4 text-primary" aria-hidden="true" />
                              <span>Ferramentas locais (Agentic Runtime)</span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Permite ao agente executar comandos shell (SSH, curl, git, CLIs) e ler/gravar arquivos locais (repositórios, artefatos e supressão de notificação).
                            </p>
                          </div>
                          <Switch
                            id="modal-enable-tools"
                            checked={enableTools}
                            onCheckedChange={setEnableTools}
                            disabled={!isAdmin}
                          />
                        </div>
                      </div>
                    )}

                    {activeProvider.driver === 'AGY_CLI' && (
                      <>
                        <Separator />
                        <div className="space-y-3">
                          <div className="flex items-center gap-2 text-sm font-medium">
                            <Shield className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                            <span>Permissões do agy (`settings.json`)</span>
                          </div>
                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="space-y-1.5">
                              <Label htmlFor="modal-allow">permissions.allow</Label>
                              <Textarea
                                id="modal-allow"
                                value={allowText}
                                onChange={(e) => setAllowText(e.target.value)}
                                placeholder={'command(regex:^ssh )\ncommand(regex:^aws )'}
                                className="font-mono text-xs"
                                rows={4}
                                disabled={!isAdmin}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="modal-deny">permissions.deny</Label>
                              <Textarea
                                id="modal-deny"
                                value={denyText}
                                onChange={(e) => setDenyText(e.target.value)}
                                placeholder={'command(regex:^rm -rf )'}
                                className="font-mono text-xs"
                                rows={4}
                                disabled={!isAdmin}
                              />
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    <DialogFooter>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={closeProviderModal}
                      >
                        Fechar
                      </Button>
                      {isAdmin && (
                        <Button type="submit" disabled={saving}>
                          <Save className="mr-2 size-4" aria-hidden="true" />
                          {saving ? 'Salvando...' : 'Salvar configurações'}
                        </Button>
                      )}
                    </DialogFooter>
                  </form>
                </TabsContent>

                <TabsContent value="test" className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Modelo para o teste</Label>
                      <Select
                        value={defaultModel}
                        onValueChange={(val) => {
                          if (val) handleSelectModel(val)
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {selectedModelInfo?.displayName || defaultModel}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {modelCatalog.map((m) => (
                            <SelectItem key={m.slug} value={m.slug}>
                              {m.displayName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Nível de esforço</Label>
                      <Select
                        value={effort}
                        onValueChange={(val) => {
                          if (val) setEffort(val)
                        }}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue>{effort}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {effortOptionsForModel.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="modal-test-prompt">Prompt de teste</Label>
                    <Textarea
                      id="modal-test-prompt"
                      value={testPrompt}
                      onChange={(e) => setTestPrompt(e.target.value)}
                      rows={3}
                    />
                  </div>

                  <Button
                    type="button"
                    className="w-full"
                    disabled={
                      !canTest ||
                      (activeIsApi
                        ? !activeProvider.status?.authenticated
                        : !activeProvider.status?.installed || !activeProvider.status?.authenticated) ||
                      testing
                    }
                    onClick={handleTestAgent}
                  >
                    {testing ? (
                      <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="mr-2 size-4" aria-hidden="true" />
                    )}
                    {testing ? 'Executando teste no agente...' : 'Executar teste (Play)'}
                  </Button>

                  {testResult && (() => {
                    const isTimeout = !testResult.ok && testResult.status === 'TIMEOUT'
                    return (
                      <div
                        className={`space-y-2 rounded-md border p-3 text-sm ${
                          isTimeout
                            ? 'border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20'
                            : 'bg-muted/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {testResult.ok ? (
                            <Badge
                              variant="secondary"
                              className="text-emerald-700 dark:text-emerald-400"
                            >
                              Resposta recebida
                            </Badge>
                          ) : isTimeout ? (
                            <Badge
                              variant="secondary"
                              className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                            >
                              <Clock className="size-3" aria-hidden="true" />
                              Timeout (tempo limite excedido)
                            </Badge>
                          ) : (
                            <Badge variant="destructive">Falha no teste</Badge>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {(testResult.durationMs / 1000).toFixed(1)}s · {testResult.modelUsed} (
                            {testResult.effortUsed})
                          </span>
                        </div>
                        <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed">
                          {testResult.responseText}
                        </pre>
                        {isTimeout && (
                          <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                            O agente não respondeu dentro do limite do teste rápido. Tente novamente ou reduza o nível de esforço.
                          </p>
                        )}
                      </div>
                    )
                  })()}
                </TabsContent>
              </Tabs>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmação de exclusão de conector de API */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir provedor de API?</AlertDialogTitle>
            <AlertDialogDescription>
              A conexão <strong>{deleteTarget?.name}</strong> será removida permanentemente. Automações que utilizam este provedor ficarão sem provedor vinculado até serem atualizadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmDeleteApiProvider()
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? 'Excluindo...' : 'Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
