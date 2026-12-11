import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  Bot,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  Play,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react'
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from '@/components/data-list-toolbar'
import { hasActiveFilters, matchesSearchQuery } from '@/lib/list-filters'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { CliTerminalPanel } from '@/components/cli-terminal-panel'
import { ViewModeToggle, useViewMode } from '@/components/view-mode-toggle'
import { LoadingState } from '@/components/loading-state'
import { useAuth } from '@/contexts/auth-context'
import { usePersistedListFilters } from '@/contexts/list-state-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import {
  api,
  type AiModelInfo,
  type AiProviderItem,
  type CliTerminalAction,
} from '@/lib/api'

const EFFORT_OPTIONS = [
  { value: 'low', label: 'Baixo (low) — rápido e econômico' },
  { value: 'medium', label: 'Médio (medium) — equilibrado' },
  { value: 'high', label: 'Alto (high) — raciocínio aprofundado' },
  { value: 'xhigh', label: 'Muito Alto (xhigh) — análises complexas' },
  { value: 'max', label: 'Máximo (max) — profundidade máxima' },
]

type ProviderModalTab = 'setup' | 'config' | 'test'

function renderProviderStatusBadge(provider: AiProviderItem) {
  const st = provider.status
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

  const [providers, setProviders] = useState<AiProviderItem[]>([])
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [viewMode, setViewMode] = useViewMode('providers', 'table')
  const [pageError, setPageError] = useState<string | null>(null)
  const { search, setSearch, filterValues, setFilterValues } =
    usePersistedListFilters('providers')

  // Modal de configuração, instalação/autenticação e teste
  const [activeProvider, setActiveProvider] = useState<AiProviderItem | null>(null)
  const [modalTab, setModalTab] = useState<ProviderModalTab>('config')
  const [terminalSession, setTerminalSession] = useState<{
    action: CliTerminalAction
    key: number
  } | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)

  const [defaultModel, setDefaultModel] = useState('')
  const [effort, setEffort] = useState('medium')
  const [timeoutSec, setTimeoutSec] = useState('300')
  const [sandbox, setSandbox] = useState(false)
  const [allowText, setAllowText] = useState('')
  const [denyText, setDenyText] = useState('')
  const [saving, setSaving] = useState(false)
  const [discovering, setDiscovering] = useState(false)
  const [modalMsg, setModalMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  // Teste rápido dentro do modal
  const [testPrompt, setTestPrompt] = useState(
    'Oi! Responda apenas com "OK" seguido de uma frase curta confirmando que você está operacional.',
  )
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    modelUsed: string
    effortUsed: string
    responseText: string
    durationMs: number
  } | null>(null)

  const loadProviders = async (silent = false) => {
    if (!silent) setLoading(true)
    setPageError(null)
    try {
      const list = await api.listAiProviders()
      setProviders(list)
      return list
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao carregar provedores.')
      return []
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    void loadProviders()
  }, [])

  const syncFormWithProvider = (provider: AiProviderItem) => {
    setDefaultModel(provider.defaultModel || provider.availableModels[0] || '')
    setEffort(String(provider.settings?.effort || 'medium'))
    setTimeoutSec(String(provider.settings?.defaultTimeoutSec ?? 300))
    setSandbox(Boolean(provider.settings?.sandbox))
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
    const resolvedTab: ProviderModalTab =
      initialTab ||
      (!provider.status?.installed || !provider.status?.authenticated ? 'setup' : 'config')

    setActiveProvider(provider)
    setModalTab(resolvedTab)
    syncFormWithProvider(provider)
    setModalMsg(null)
    setTestResult(null)
    setTerminalSession(
      autoTerminalAction ? { action: autoTerminalAction, key: Date.now() } : null,
    )
  }

  const closeProviderModal = () => {
    setActiveProvider(null)
    setTerminalSession(null)
  }

  const handleScanEnvironment = async () => {
    setScanning(true)
    setPageError(null)
    try {
      const updated = await api.scanAiProviders()
      setProviders(updated)
      if (activeProvider) {
        const refreshed = updated.find((p) => p.slug === activeProvider.slug)
        if (refreshed) {
          setActiveProvider(refreshed)
        }
      }
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Erro ao verificar o ambiente.')
    } finally {
      setScanning(false)
    }
  }

  const startCliAction = (action: CliTerminalAction) => {
    setModalMsg(null)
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
        setModalMsg({
          type: 'ok',
          text: 'CLI instalado com sucesso. Agora clique em "Autenticar conta" para conectar suas credenciais.',
        })
      } else if (currentAction === 'update') {
        setModalMsg({ type: 'ok', text: 'CLI atualizado com sucesso.' })
      } else if (currentAction === 'login') {
        setModalMsg({
          type: 'ok',
          text: 'Autenticação concluída e catálogo de modelos atualizado.',
        })
      }
    }
  }

  const handleLogoutProvider = async () => {
    if (!activeProvider) return
    setLoggingOut(true)
    setModalMsg(null)
    setTerminalSession(null)
    try {
      const updated = await api.logoutAiProvider(activeProvider.slug)
      setActiveProvider(updated)
      await loadProviders(true)
      setModalMsg({ type: 'ok', text: 'Sessão desconectada do ambiente.' })
    } catch (err) {
      setModalMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao desconectar conta.',
      })
    } finally {
      setLoggingOut(false)
    }
  }

  const handleDiscoverModels = async () => {
    if (!activeProvider) return
    setDiscovering(true)
    setModalMsg(null)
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
      setModalMsg({
        type: 'ok',
        text: res.discoveredLive
          ? `${res.models.length} modelos atualizados diretamente do CLI.`
          : 'Lista padrão mantida.',
      })
    } catch (err) {
      setModalMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao descobrir modelos.',
      })
    } finally {
      setDiscovering(false)
    }
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeProvider) return
    setSaving(true)
    setModalMsg(null)
    try {
      const permissionsAllow = allowText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
      const permissionsDeny = denyText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)

      await api.updateAiProvider(activeProvider.slug, {
        defaultModel,
        settings: {
          effort,
          defaultTimeoutSec: parseInt(timeoutSec, 10) || 300,
          sandbox,
          permissionsAllow,
          permissionsDeny,
        },
      })
      const list = await loadProviders(true)
      const refreshed = list.find((p) => p.slug === activeProvider.slug)
      if (refreshed) setActiveProvider(refreshed)
      setModalMsg({ type: 'ok', text: 'Configurações salvas com sucesso.' })
    } catch (err) {
      setModalMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar configurações.',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleTestAgent = async () => {
    if (!activeProvider) return
    setTesting(true)
    setTestResult(null)
    setModalMsg(null)
    try {
      const res = await api.testAiProvider(activeProvider.slug, {
        prompt: testPrompt,
        model: defaultModel || undefined,
        effort,
      })
      setTestResult(res)
    } catch (err) {
      setModalMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao testar agente.',
      })
    } finally {
      setTesting(false)
    }
  }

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
    const installed = Boolean(p.status?.installed)
    const authenticated = Boolean(p.status?.authenticated)

    return (
      <div className="flex items-center justify-end gap-1.5">
        {isAdmin && !installed && (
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

        {isAdmin && installed && !authenticated && (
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

        {installed && authenticated && (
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
          { value: 'AUTHENTICATED', label: 'Autenticado' },
          { value: 'UNAUTHENTICATED', label: 'Não autenticado' },
          { value: 'NOT_INSTALLED', label: 'Não instalado' },
        ],
      },
    ],
    [],
  )

  const filteredProviders = useMemo(() => {
    return providers.filter((p) => {
      if (
        !matchesSearchQuery(
          search,
          p.name,
          p.slug,
          p.defaultModel,
          p.driver,
          p.status?.version,
          p.status?.binaryPath,
        )
      ) {
        return false
      }
      const authState = !p.status?.installed
        ? 'NOT_INSTALLED'
        : !p.status?.authenticated
          ? 'UNAUTHENTICATED'
          : 'AUTHENTICATED'
      if (filterValues.authStatus && authState !== filterValues.authStatus) {
        return false
      }
      return true
    })
  }, [providers, search, filterValues])

  const isFiltering = Boolean(search.trim() || hasActiveFilters(filterValues))
  const visibleIds = useMemo(() => filteredProviders.map((p) => p.id), [filteredProviders])
  const {
    selectedCount,
    isSelected,
    toggleOne,
    toggleAllVisible,
    allVisibleSelected,
    someVisibleSelected,
    clearSelection,
  } = useRowSelection(visibleIds, 'providers')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Provedores de IA</h1>
          <p className="text-sm text-muted-foreground">
            Instale e autentique os CLIs dos agentes diretamente pela interface, com persistência isolada no ambiente da aplicação.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          <Button variant="outline" size="sm" disabled={scanning} onClick={handleScanEnvironment}>
            {scanning ? (
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="mr-2 size-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            )}
            {scanning ? 'Verificando...' : 'Verificar Ambiente'}
          </Button>
        </div>
      </div>

      {pageError && (
        <Alert variant="destructive">
          <AlertTitle>Erro</AlertTitle>
          <AlertDescription>{pageError}</AlertDescription>
        </Alert>
      )}

      <DataListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por nome, slug ou modelo..."
        filters={filterDefinitions}
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        selectedCount={selectedCount}
        onClearSelection={clearSelection}
      />

      {viewMode === 'table' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Agentes disponíveis (
              {filteredProviders.length === providers.length
                ? providers.length
                : `${filteredProviders.length} de ${providers.length}`}
              )
            </CardTitle>
            <CardDescription>
              Escolha quais CLIs deseja instalar no ambiente, conecte sua conta via terminal interativo e defina o modelo padrão.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allVisibleSelected}
                      indeterminate={someVisibleSelected}
                      onCheckedChange={() => toggleAllVisible()}
                      disabled={loading || filteredProviders.length === 0}
                      aria-label="Selecionar todos os provedores de IA listados"
                    />
                  </TableHead>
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
                    <TableCell colSpan={7}>
                      <LoadingState compact />
                    </TableCell>
                  </TableRow>
                ) : filteredProviders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                      {isFiltering
                        ? 'Nenhum provedor de IA encontrado para a busca ou filtros aplicados.'
                        : 'Nenhum provedor de IA disponível.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredProviders.map((p) => (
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
                        <div className="flex items-center gap-2">
                          <Bot className="size-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                          <div>
                            <div>{p.name}</div>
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
                      <TableCell
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {renderQuickActionButtons(p)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : loading ? (
        <LoadingState />
      ) : filteredProviders.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {isFiltering
              ? 'Nenhum provedor de IA encontrado para a busca ou filtros aplicados.'
              : 'Nenhum provedor de IA disponível.'}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredProviders.map((p) => (
            <Card
              key={p.id}
              className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                isSelected(p.id) ? 'ring-2 ring-primary/40' : ''
              }`}
              onClick={() => openProviderModal(p)}
            >
              <CardHeader className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <div onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected(p.id)}
                          onCheckedChange={(checked) => toggleOne(p.id, Boolean(checked))}
                          aria-label={`Selecionar provedor ${p.name}`}
                        />
                      </div>
                      <Bot className="size-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                      <CardTitle className="text-base">{p.name}</CardTitle>
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">{p.slug}</div>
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

      {/* Modal de Instalação, Autenticação, Configurações e Teste */}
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
                  <div className="flex items-center gap-2">
                    <Bot className="size-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <DialogTitle>{activeProvider.name}</DialogTitle>
                  </div>
                  {renderProviderStatusBadge(activeProvider)}
                </div>
                <DialogDescription className="font-mono text-xs">
                  {activeProvider.status?.binaryPath
                    ? `${activeProvider.status.binaryPath}${activeProvider.status.version ? ` · ${activeProvider.status.version}` : ''}`
                    : 'Binário ainda não instalado no ambiente'}
                </DialogDescription>
              </DialogHeader>

              {modalMsg && (
                <Alert variant={modalMsg.type === 'error' ? 'destructive' : 'default'}>
                  <AlertDescription>{modalMsg.text}</AlertDescription>
                </Alert>
              )}

              <Tabs
                value={modalTab}
                onValueChange={(v) => setModalTab(v as ProviderModalTab)}
                className="space-y-4"
              >
                <TabsList className="w-full md:grid md:grid-cols-3">
                  <TabsTrigger value="setup">Instalação & Conta</TabsTrigger>
                  <TabsTrigger value="config">Configurações</TabsTrigger>
                  <TabsTrigger value="test">Testar Agente</TabsTrigger>
                </TabsList>

                <TabsContent value="setup" className="space-y-4">
                  {activeProvider.status?.details && (
                    <div className="rounded-md border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap text-muted-foreground">
                      {activeProvider.status.details}
                    </div>
                  )}

                  {isAdmin ? (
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
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={loggingOut}
                              onClick={handleLogoutProvider}
                            >
                              {loggingOut ? (
                                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <LogOut className="mr-2 size-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                              )}
                              Desconectar
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Apenas administradores podem instalar, atualizar ou autenticar CLIs no ambiente.
                    </p>
                  )}

                  {terminalSession && isAdmin && (
                    <CliTerminalPanel
                      providerSlug={activeProvider.slug}
                      action={terminalSession.action}
                      sessionKey={terminalSession.key}
                      onSessionComplete={handleTerminalComplete}
                    />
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
                            disabled={discovering || !activeProvider.status?.installed}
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
                      !activeProvider.status?.installed ||
                      !activeProvider.status?.authenticated ||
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

                  {testResult && (
                    <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge
                          variant={testResult.ok ? 'secondary' : 'destructive'}
                          className={testResult.ok ? 'text-emerald-700 dark:text-emerald-400' : ''}
                        >
                          {testResult.ok ? 'Resposta recebida' : 'Falha no teste'}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {(testResult.durationMs / 1000).toFixed(1)}s · {testResult.modelUsed} (
                          {testResult.effortUsed})
                        </span>
                      </div>
                      <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed">
                        {testResult.responseText}
                      </pre>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
