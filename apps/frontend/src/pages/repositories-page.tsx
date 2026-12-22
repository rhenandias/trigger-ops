import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FolderGit2,
  GitBranch,
  HardDrive,
  Layers,
  Loader2,
  Lock,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react'
import { BulkDeleteActionsMenu } from '@/components/bulk-actions-menu'
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from '@/components/data-list-toolbar'
import { hasActiveFilters } from '@/lib/list-filters'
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
import { usePersistedListFilters } from '@/contexts/list-state-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import {
  api,
  type CodeRepositoryItem,
  type CodeRepositoryStatus,
  type GitInstallationInfo,
  type GitProviderItem,
  type GitProviderType,
  type GitProviderTypeMeta,
  type RemoteRepositoryItem,
} from '@/lib/api'

const PROVIDER_TYPE_LABELS: Record<string, string> = {
  GITHUB_APP: 'GitHub App',
  GITLAB_APP: 'GitLab App',
  BITBUCKET_APP: 'Bitbucket App',
}

function getProviderTypeLabel(
  type: string,
  providerTypes?: GitProviderTypeMeta[],
): string {
  const fromMeta = providerTypes?.find((pt) => pt.type === type)?.label
  return fromMeta || PROVIDER_TYPE_LABELS[type] || type
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let idx = 0
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx += 1
  }
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Nunca'
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function renderRepoStatusBadge(status: CodeRepositoryStatus) {
  switch (status) {
    case 'READY':
      return (
        <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-3" /> Pronto
        </Badge>
      )
    case 'CLONING':
      return (
        <Badge variant="secondary" className="gap-1 text-sky-700 dark:text-sky-400">
          <Loader2 className="size-3 animate-spin" /> Clonando...
        </Badge>
      )
    case 'SYNCING':
      return (
        <Badge variant="secondary" className="gap-1 text-indigo-700 dark:text-indigo-400">
          <Loader2 className="size-3 animate-spin" /> Sincronizando...
        </Badge>
      )
    case 'PENDING':
      return (
        <Badge variant="outline" className="gap-1">
          <Loader2 className="size-3 animate-spin" /> Na fila
        </Badge>
      )
    case 'DELETING':
      return (
        <Badge variant="outline" className="gap-1 text-amber-700 dark:text-amber-400">
          <Loader2 className="size-3 animate-spin" /> Removendo...
        </Badge>
      )
    case 'ERROR':
      return (
        <Badge variant="destructive" className="gap-1">
          <AlertCircle className="size-3" /> Erro
        </Badge>
      )
  }
}

export function RepositoriesPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'

  const [activeTab, setActiveTab] = useState<'repositories' | 'providers'>('repositories')
  const [reposViewMode, setReposViewMode] = useViewMode('code_repositories', 'table')
  const [providersViewMode, setProvidersViewMode] = useViewMode('git_providers', 'table')

  const [loading, setLoading] = useState(true)
  const [providerTypes, setProviderTypes] = useState<GitProviderTypeMeta[]>([])
  const [allProvidersCatalog, setAllProvidersCatalog] = useState<GitProviderItem[]>([])
  const [providers, setProviders] = useState<GitProviderItem[]>([])
  const [providersTotal, setProvidersTotal] = useState(0)
  const [providersTotalPages, setProvidersTotalPages] = useState(1)
  const [repos, setRepos] = useState<CodeRepositoryItem[]>([])
  const [reposTotal, setReposTotal] = useState(0)
  const [reposTotalPages, setReposTotalPages] = useState(1)
  const [summary, setSummary] = useState({
    totalCount: 0,
    readyCount: 0,
    totalDiskBytes: 0,
    baseDir: '/data/repos',
  })

  const [copiedPath, setCopiedPath] = useState<string | null>(null)
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null)
  const [syncingAll, setSyncingAll] = useState(false)
  const {
    search: repoSearch,
    setSearch: setRepoSearch,
    filterValues: repoFilters,
    setFilterValues: setRepoFilters,
    page: repoPage,
    setPage: setRepoPage,
    perPage: repoPerPage,
    setPerPage: setRepoPerPage,
    buildDetailNavState: buildRepoDetailNavState,
  } = usePersistedListFilters('code_repositories')
  const {
    search: providerSearch,
    setSearch: setProviderSearch,
    filterValues: providerFilters,
    setFilterValues: setProviderFilters,
    page: providerPage,
    setPage: setProviderPage,
    perPage: providerPerPage,
    setPerPage: setProviderPerPage,
  } = usePersistedListFilters('git_providers')

  // Modais de detalhes (lista -> clica -> detalhes)
  const [detailRepoId, setDetailRepoId] = useState<string | null>(null)
  const [detailProviderId, setDetailProviderId] = useState<string | null>(null)

  // Modal de conectar provedor Git
  const [providerModalOpen, setProviderModalOpen] = useState(false)
  const [selectedProviderType, setSelectedProviderType] = useState<GitProviderType>('GITHUB_APP')
  const [providerName, setProviderName] = useState('')
  const [appId, setAppId] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [discovering, setDiscovering] = useState(false)
  const [installations, setInstallations] = useState<GitInstallationInfo[]>([])
  const [selectedInstallationId, setSelectedInstallationId] = useState('')
  const [savingProvider, setSavingProvider] = useState(false)

  // Modal de adicionar repositórios (apenas novos)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [addProviderId, setAddProviderId] = useState('')
  const [remoteRepos, setRemoteRepos] = useState<RemoteRepositoryItem[]>([])
  const [loadingRemote, setLoadingRemote] = useState(false)
  const [remoteSearch, setRemoteSearch] = useState('')
  const [selectedExternalIds, setSelectedExternalIds] = useState<string[]>([])
  const [addingRepos, setAddingRepos] = useState(false)

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const [typesRes, allProvidersRes, providersRes, reposRes] = await Promise.all([
          api.listGitProviderTypes(),
          api.listGitProviders({ perPage: 500 }),
          api.listGitProviders({
            providerType: providerFilters.providerType || undefined,
            accountType: providerFilters.accountType || undefined,
            search: providerSearch.trim() || undefined,
            page: providerPage,
            perPage: providerPerPage,
          }),
          api.listRepositories({
            status: repoFilters.status || undefined,
            visibility: repoFilters.visibility || undefined,
            providerId: repoFilters.providerId || undefined,
            search: repoSearch.trim() || undefined,
            page: repoPage,
            perPage: repoPerPage,
          }),
        ])
        setProviderTypes(typesRes)
        setAllProvidersCatalog(allProvidersRes.items)
        setProviders(providersRes.items)
        setProvidersTotal(providersRes.total)
        setProvidersTotalPages(providersRes.totalPages)
        if (providersRes.page !== providerPage) setProviderPage(providersRes.page)

        setRepos(reposRes.items)
        setReposTotal(reposRes.total)
        setReposTotalPages(reposRes.totalPages)
        if (reposRes.page !== repoPage) setRepoPage(reposRes.page)
        setSummary(reposRes.summary)
      } catch (err) {
        if (!silent) {
          toastError(
            err instanceof Error ? err.message : 'Erro ao carregar repositórios de código.',
          )
        }
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [
      providerFilters,
      providerSearch,
      providerPage,
      providerPerPage,
      setProviderPage,
      repoFilters,
      repoSearch,
      repoPage,
      repoPerPage,
      setRepoPage,
    ],
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAll()
    }, 150)
    return () => clearTimeout(timer)
  }, [loadAll])

  const hasActiveJobs = useMemo(
    () =>
      repos.some((r) => ['PENDING', 'CLONING', 'SYNCING', 'DELETING'].includes(r.status)),
    [repos],
  )

  useEffect(() => {
    if (!hasActiveJobs) return
    const timer = setInterval(() => {
      void loadAll(true)
    }, 3000)
    return () => clearInterval(timer)
  }, [hasActiveJobs, loadAll])

  const detailRepo = useMemo(
    () => repos.find((r) => r.id === detailRepoId) || null,
    [repos, detailRepoId],
  )

  useEffect(() => {
    if (detailRepo?.lastError) {
      toastError(detailRepo.lastError, 'Erro na última operação')
    }
  }, [detailRepo?.id, detailRepo?.lastError])

  const detailProvider = useMemo(
    () => providers.find((p) => p.id === detailProviderId) || null,
    [providers, detailProviderId],
  )

  const repoFilterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: 'status',
        label: 'Status',
        allLabel: 'Todos os status',
        options: [
          { value: 'READY', label: 'Pronto' },
          { value: 'SYNCING', label: 'Sincronizando' },
          { value: 'CLONING', label: 'Clonando' },
          { value: 'PENDING', label: 'Na fila' },
          { value: 'ERROR', label: 'Erro' },
        ],
      },
      {
        key: 'visibility',
        label: 'Visibilidade',
        allLabel: 'Qualquer visibilidade',
        options: [
          { value: 'PRIVATE', label: 'Privado' },
          { value: 'PUBLIC', label: 'Público' },
        ],
      },
      {
        key: 'providerId',
        label: 'Provedor Git',
        allLabel: 'Todos os provedores',
        options: allProvidersCatalog.map((p) => ({
          value: p.id,
          label: p.name,
        })),
      },
    ],
    [allProvidersCatalog],
  )

  const providerFilterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: 'providerType',
        label: 'Tipo',
        allLabel: 'Todos os tipos',
        options:
          providerTypes.length > 0
            ? providerTypes.map((pt) => ({ value: pt.type, label: pt.label }))
            : [{ value: 'GITHUB_APP', label: 'GitHub App' }],
      },
      {
        key: 'accountType',
        label: 'Tipo de conta',
        allLabel: 'Qualquer conta',
        options: [
          { value: 'Organization', label: 'Organização' },
          { value: 'User', label: 'Usuário' },
        ],
      },
    ],
    [providerTypes],
  )

  const filteredLocalRepos = repos
  const filteredProviders = providers

  const isFilteringProviders = Boolean(
    providerSearch.trim() || hasActiveFilters(providerFilters),
  )

  const visibleRepoIds = useMemo(
    () => filteredLocalRepos.map((r) => r.id),
    [filteredLocalRepos],
  )
  const repoSelection = useRowSelection(visibleRepoIds, 'code_repositories')

  const visibleProviderIds = useMemo(
    () => filteredProviders.map((p) => p.id),
    [filteredProviders],
  )
  const providerSelection = useRowSelection(visibleProviderIds, 'git_providers')

  const filteredRemoteRepos = useMemo(() => {
    const q = remoteSearch.trim().toLowerCase()
    if (!q) return remoteRepos
    return remoteRepos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        (r.language || '').toLowerCase().includes(q),
    )
  }, [remoteRepos, remoteSearch])

  const selectedAddProvider = useMemo(
    () => allProvidersCatalog.find((p) => p.id === addProviderId) || null,
    [allProvidersCatalog, addProviderId],
  )

  const selectedInstallation = useMemo(
    () => installations.find((i) => i.installationId === selectedInstallationId) || null,
    [installations, selectedInstallationId],
  )

  const openProviderModal = () => {
    setSelectedProviderType('GITHUB_APP')
    setProviderName('')
    setAppId('')
    setPrivateKey('')
    setInstallations([])
    setSelectedInstallationId('')
    setProviderModalOpen(true)
  }

  const handlePemFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const content = await file.text()
    setPrivateKey(content)
    e.target.value = ''
  }

  const handleDiscoverInstallations = async () => {
    if (!appId.trim() || !privateKey.trim()) {
      toastError('Informe o App ID e a chave privada (.pem) antes de validar.', 'Falha na validação')
      return
    }
    setDiscovering(true)
    try {
      const res = await api.discoverGitProvider({
        providerType: selectedProviderType,
        config: { appId: appId.trim() },
        secrets: { privateKey: privateKey.trim() },
      })
      setInstallations(res.installations)
      if (res.installations.length === 0) {
        toastError(
          'O GitHub App foi autenticado, mas não possui nenhuma instalação ativa. Instale o app na sua organização no GitHub primeiro.',
          'Falha na validação',
        )
      } else {
        const first = res.installations[0]
        setSelectedInstallationId(first.installationId)
        if (!providerName.trim()) {
          setProviderName(`GitHub — ${first.accountLogin}`)
        }
        toastSuccess(`${res.installations.length} instalação(ões) localizada(s) com sucesso.`)
      }
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : 'Falha ao validar credenciais do provedor.',
        'Falha na validação',
      )
    } finally {
      setDiscovering(false)
    }
  }

  const handleSaveProvider = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedInstallation) {
      toastError(
        'Valide as credenciais e selecione uma instalação antes de salvar.',
        'Falha na validação',
      )
      return
    }

    setSavingProvider(true)
    try {
      await api.createGitProvider({
        providerType: selectedProviderType,
        name: providerName.trim() || `GitHub — ${selectedInstallation.accountLogin}`,
        accountLogin: selectedInstallation.accountLogin,
        accountType: selectedInstallation.accountType,
        config: {
          appId: appId.trim(),
          installationId: selectedInstallation.installationId,
          appName: selectedInstallation.appName,
          appSlug: selectedInstallation.appSlug,
          permissions: selectedInstallation.permissions ?? {},
        },
        secrets: {
          privateKey: privateKey.trim(),
        },
      })
      setProviderModalOpen(false)
      toastSuccess(
        `Provedor "${providerName.trim() || selectedInstallation.accountLogin}" conectado com sucesso.`,
      )
      await loadAll()
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao salvar provedor Git.')
    } finally {
      setSavingProvider(false)
    }
  }

  const handleTestProvider = async (id: string) => {
    setTestingProviderId(id)
    try {
      const res = await api.testGitProvider(id)
      if (res.ok) {
        toastSuccess(res.message)
      } else {
        toastError(res.message)
      }
      await loadAll(true)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao testar provedor.')
    } finally {
      setTestingProviderId(null)
    }
  }

  const handleDeleteProvider = async (id: string) => {
    try {
      await api.deleteGitProvider(id)
      providerSelection.removeSelected(id)
      if (detailProviderId === id) setDetailProviderId(null)
      toastSuccess('Provedor removido com sucesso.')
      await loadAll()
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao remover provedor.')
    }
  }

  const handleBulkDeleteProviders = async () => {
    if (providerSelection.selectedIds.length === 0) return
    const targetIds = [...providerSelection.selectedIds]
    const results = await Promise.allSettled(
      targetIds.map((id) => api.deleteGitProvider(id)),
    )
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === 'fulfilled',
    )
    const failedCount = targetIds.length - succeededIds.length

    if (succeededIds.length > 0) {
      providerSelection.removeManySelected(succeededIds)
      if (detailProviderId && succeededIds.includes(detailProviderId)) {
        setDetailProviderId(null)
      }
      await loadAll()
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? '1 provedor Git removido com sucesso.'
          : `${succeededIds.length} provedores Git removidos com sucesso.`,
      )
    } else {
      toastError(
        `Não foi possível remover ${failedCount} de ${targetIds.length} provedor(es) Git.`,
      )
    }
  }

  const loadRemoteForProvider = async (providerId: string) => {
    setLoadingRemote(true)
    setSelectedExternalIds([])
    try {
      const list = await api.listRemoteRepositories(providerId)
      setRemoteRepos(list)
    } catch (err) {
      setRemoteRepos([])
      toastError(
        err instanceof Error ? err.message : 'Erro ao consultar repositórios remotos.',
      )
    } finally {
      setLoadingRemote(false)
    }
  }

  const openAddReposModal = (preferredProviderId?: string) => {
    const targetId = preferredProviderId || allProvidersCatalog[0]?.id || ''
    setAddProviderId(targetId)
    setRemoteSearch('')
    setSelectedExternalIds([])
    setAddModalOpen(true)
    if (targetId) {
      void loadRemoteForProvider(targetId)
    }
  }

  const toggleExternalSelection = (externalId: string) => {
    setSelectedExternalIds((prev) =>
      prev.includes(externalId) ? prev.filter((id) => id !== externalId) : [...prev, externalId],
    )
  }

  const handleAddSelectedRepositories = async () => {
    if (!addProviderId || selectedExternalIds.length === 0) return
    setAddingRepos(true)
    try {
      const res = await api.addRepositories({
        gitProviderId: addProviderId,
        externalIds: selectedExternalIds,
      })
      setAddModalOpen(false)
      setActiveTab('repositories')
      toastSuccess(
        `${res.addedCount} repositório(s) enfileirado(s) para clone em segundo plano.`,
      )
      await loadAll(true)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao adicionar repositórios.')
    } finally {
      setAddingRepos(false)
    }
  }

  const handleSyncOne = async (id: string) => {
    try {
      await api.syncRepository(id)
      await loadAll(true)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao iniciar sincronização.')
    }
  }

  const handleSyncAll = async () => {
    setSyncingAll(true)
    try {
      const res = await api.syncAllRepositories()
      toastSuccess(
        `${res.queuedCount} repositório(s) enfileirado(s) para sincronização.`,
      )
      await loadAll(true)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao sincronizar repositórios.')
    } finally {
      setSyncingAll(false)
    }
  }

  const handleDeleteRepo = async (id: string) => {
    try {
      await api.deleteRepository(id)
      repoSelection.removeSelected(id)
      if (detailRepoId === id) setDetailRepoId(null)
      toastSuccess('Remoção do repositório iniciada.')
      await loadAll(true)
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao remover repositório.')
    }
  }

  const handleBulkDeleteRepos = async () => {
    if (repoSelection.selectedIds.length === 0) return
    const targetIds = [...repoSelection.selectedIds]
    const results = await Promise.allSettled(
      targetIds.map((id) => api.deleteRepository(id)),
    )
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === 'fulfilled',
    )
    const failedCount = targetIds.length - succeededIds.length

    if (succeededIds.length > 0) {
      repoSelection.removeManySelected(succeededIds)
      if (detailRepoId && succeededIds.includes(detailRepoId)) {
        setDetailRepoId(null)
      }
      await loadAll(true)
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? 'Remoção de 1 repositório iniciada.'
          : `Remoção de ${succeededIds.length} repositórios iniciada.`,
      )
    } else {
      toastError(
        `Não foi possível iniciar a remoção de ${failedCount} de ${targetIds.length} repositório(s).`,
      )
    }
  }

  const handleCopyPath = async (localPath: string) => {
    try {
      await navigator.clipboard.writeText(localPath)
      setCopiedPath(localPath)
      setTimeout(() => setCopiedPath(null), 1500)
    } catch {
      // ignora erro de clipboard
    }
  }

  const openRepositoryMetrics = (repoId: string) => {
    navigate(`/repositories/${repoId}/metrics`, {
      state: buildRepoDetailNavState('/repositories', 'Repositórios de Código'),
    })
  }

  const openGlobalMetrics = () => {
    navigate('/repositories/metrics', {
      state: buildRepoDetailNavState('/repositories', 'Repositórios de Código'),
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repositórios de Código</h1>
          <p className="text-sm text-muted-foreground">
            Central de repositórios clonados no container e provedores Git para investigação segura pelos agentes.
          </p>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'repositories' | 'providers')}
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="repositories" className="gap-2">
              <FolderGit2 className="size-4 text-orange-600 dark:text-orange-400" />
              Repositórios
              <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                {repos.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="providers" className="gap-2">
              <PlugZap className="size-4 text-sky-600 dark:text-sky-400" />
              Provedores Git
              <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[10px]">
                {providers.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          {activeTab === 'repositories' ? (
            <div className="flex flex-wrap items-center gap-2">
              <ViewModeToggle value={reposViewMode} onChange={setReposViewMode} />
              <Button
                variant="outline"
                size="sm"
                onClick={openGlobalMetrics}
                disabled={summary.readyCount === 0}
                title="Abrir tela separada com as métricas consolidadas de todos os repositórios clonados"
              >
                <Layers className="mr-1.5 size-4 text-sky-600 dark:text-sky-400" />
                Métricas Gerais
              </Button>
              {canEdit && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleSyncAll}
                    disabled={syncingAll || repos.length === 0}
                  >
                    {syncingAll ? (
                      <Loader2 className="mr-1.5 size-4 animate-spin" />
                    ) : (
                      <RefreshCw className="mr-1.5 size-4" />
                    )}
                    Sincronizar Todos
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => openAddReposModal()}
                    disabled={providers.length === 0}
                  >
                    <Plus className="mr-1.5 size-4" />
                    Adicionar Repositórios
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <ViewModeToggle value={providersViewMode} onChange={setProvidersViewMode} />
              {canEdit && (
                <Button size="sm" onClick={openProviderModal}>
                  <PlugZap className="mr-1.5 size-4" />
                  Conectar Provedor
                </Button>
              )}
            </div>
          )}
        </div>

        {/* ABA 1: REPOSITÓRIOS */}
        <TabsContent value="repositories" className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <FolderGit2 className="size-3.5" />
              {summary.totalCount} repositório(s) ({summary.readyCount} pronto(s))
            </span>
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="size-3.5" />
              {formatBytes(summary.totalDiskBytes)} em disco
            </span>
            <span className="font-mono text-[11px]">Base: {summary.baseDir}</span>
          </div>

          <DataListToolbar
            searchValue={repoSearch}
            onSearchChange={setRepoSearch}
            searchPlaceholder="Buscar por nome, slug ou caminho..."
            filters={repoFilterDefinitions}
            filterValues={repoFilters}
            onFilterValuesChange={setRepoFilters}
            selectedCount={repoSelection.selectedCount}
            onClearSelection={repoSelection.clearSelection}
            toolbarActions={
              canEdit ? (
                <BulkDeleteActionsMenu
                  selectedCount={repoSelection.selectedCount}
                  singularLabel="repositório"
                  pluralLabel="repositórios"
                  gender="m"
                  actionVerb="Apagar"
                  busyVerb="Apagando..."
                  confirmDescription={
                    repoSelection.selectedCount === 1
                      ? 'O diretório local do repositório selecionado será removido permanentemente do container. O repositório remoto não será afetado.'
                      : `Os diretórios locais dos ${repoSelection.selectedCount} repositórios selecionados serão removidos permanentemente do container. Os repositórios remotos não serão afetados.`
                  }
                  onConfirmDelete={handleBulkDeleteRepos}
                />
              ) : undefined
            }
          />

          {reposViewMode === 'table' ? (
            <Card>
              <CardHeader>
                <CardTitle>Repositórios Clonados</CardTitle>
                <CardDescription>
                  Clique em um repositório para visualizar caminho local, último commit, logs de erro e ações.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={repoSelection.allVisibleSelected}
                          indeterminate={repoSelection.someVisibleSelected}
                          onCheckedChange={() => repoSelection.toggleAllVisible()}
                          disabled={loading || filteredLocalRepos.length === 0}
                          aria-label="Selecionar todos os repositórios listados"
                        />
                      </TableHead>
                      <TableHead>Repositório</TableHead>
                      <TableHead>Branch</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Disco</TableHead>
                      <TableHead>Último Sync</TableHead>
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
                    ) : filteredLocalRepos.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                          {allProvidersCatalog.length === 0
                            ? 'Conecte um provedor Git na aba "Provedores Git" para começar a baixar repositórios.'
                            : summary.totalCount === 0
                              ? 'Nenhum repositório clonado ainda. Clique em "Adicionar Repositórios".'
                              : 'Nenhum repositório corresponde ao filtro informado.'}
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredLocalRepos.map((repo) => {
                        const busy = ['PENDING', 'CLONING', 'SYNCING', 'DELETING'].includes(repo.status)
                        return (
                          <TableRow
                            key={repo.id}
                            data-state={repoSelection.isSelected(repo.id) ? 'selected' : undefined}
                            className="cursor-pointer hover:bg-muted/50"
                            onClick={() => setDetailRepoId(repo.id)}
                          >
                            <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                              <Checkbox
                                checked={repoSelection.isSelected(repo.id)}
                                onCheckedChange={(checked) =>
                                  repoSelection.toggleOne(repo.id, Boolean(checked))
                                }
                                aria-label={`Selecionar repositório ${repo.fullName}`}
                              />
                            </TableCell>
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2">
                                <FolderGit2 className="size-4 shrink-0 text-orange-600 dark:text-orange-400" />
                                <span>{repo.fullName}</span>
                                <Badge variant="outline" className="gap-1 text-[10px]">
                                  {repo.isPrivate ? (
                                    <>
                                      <Lock className="size-2.5" /> Privado
                                    </>
                                  ) : (
                                    <>
                                      <Unlock className="size-2.5" /> Público
                                    </>
                                  )}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className="font-mono text-xs text-muted-foreground">
                              {repo.defaultBranch}
                            </TableCell>
                            <TableCell>{renderRepoStatusBadge(repo.status)}</TableCell>
                            <TableCell className="text-right font-mono text-xs">
                              {formatBytes(repo.diskSizeBytes)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDateTime(repo.lastSyncedAt)}
                            </TableCell>
                            <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openRepositoryMetrics(repo.id)}
                                  disabled={repo.status !== 'READY' && repo.status !== 'SYNCING'}
                                  title="Abrir métricas individuais deste repositório"
                                >
                                  <BarChart3 className="mr-1.5 size-3.5 text-orange-600 dark:text-orange-400" />
                                  Métricas
                                </Button>
                                {canEdit && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleSyncOne(repo.id)}
                                    disabled={busy}
                                  >
                                    <RefreshCw className={`mr-1.5 size-3.5 ${busy ? 'animate-spin' : ''}`} />
                                    Sincronizar
                                  </Button>
                                )}
                                <Button size="sm" onClick={() => setDetailRepoId(repo.id)}>
                                  Detalhes
                                </Button>
                                {canEdit && (
                                  <AlertDialog>
                                    <AlertDialogTrigger
                                      render={
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          disabled={repo.status === 'DELETING'}
                                          aria-label="Apagar repositório"
                                          title="Apagar repositório do disco"
                                        >
                                          <Trash2 className="size-4 text-destructive" />
                                        </Button>
                                      }
                                    />
                                    <AlertDialogContent>
                                      <AlertDialogHeader>
                                        <AlertDialogTitle>Apagar repositório do disco?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                          O diretório local <code>{repo.localPath}</code> será removido permanentemente do container. O repositório remoto não será afetado.
                                        </AlertDialogDescription>
                                      </AlertDialogHeader>
                                      <AlertDialogFooter>
                                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                        <AlertDialogAction onClick={() => handleDeleteRepo(repo.id)}>
                                          Apagar do disco
                                        </AlertDialogAction>
                                      </AlertDialogFooter>
                                    </AlertDialogContent>
                                  </AlertDialog>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })
                    )}
                  </TableBody>
                </Table>

                <TablePaginationBar
                  total={reposTotal}
                  page={repoPage}
                  perPage={repoPerPage}
                  totalPages={reposTotalPages}
                  onPageChange={setRepoPage}
                  onPerPageChange={setRepoPerPage}
                  disabled={loading}
                />
              </CardContent>
            </Card>
          ) : loading ? (
            <LoadingState />
          ) : filteredLocalRepos.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {providers.length === 0
                  ? 'Conecte um provedor Git na aba "Provedores Git" para começar a baixar repositórios.'
                  : repos.length === 0
                    ? 'Nenhum repositório clonado ainda. Clique em "Adicionar Repositórios".'
                    : 'Nenhum repositório corresponde ao filtro informado.'}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredLocalRepos.map((repo) => {
                const busy = ['PENDING', 'CLONING', 'SYNCING', 'DELETING'].includes(repo.status)
                return (
                  <Card
                    key={repo.id}
                    className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                      repoSelection.isSelected(repo.id) ? 'ring-2 ring-primary/40' : ''
                    }`}
                    onClick={() => setDetailRepoId(repo.id)}
                  >
                    <CardHeader className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <div onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={repoSelection.isSelected(repo.id)}
                              onCheckedChange={(checked) =>
                                repoSelection.toggleOne(repo.id, Boolean(checked))
                              }
                              aria-label={`Selecionar repositório ${repo.fullName}`}
                            />
                          </div>
                          <FolderGit2 className="size-4 shrink-0 text-orange-600 dark:text-orange-400" />
                          <CardTitle className="truncate text-base">{repo.fullName}</CardTitle>
                        </div>
                        {renderRepoStatusBadge(repo.status)}
                      </div>
                      <CardDescription className="flex items-center gap-2 font-mono text-xs">
                        <GitBranch className="size-3" />
                        <span>{repo.defaultBranch}</span>
                        <span>•</span>
                        <span>{formatBytes(repo.diskSizeBytes)}</span>
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {repo.isPrivate ? 'Privado' : 'Público'}
                        </Badge>
                        {repo.language && (
                          <Badge variant="secondary" className="text-[10px]">
                            {repo.language}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Último sync: {formatDateTime(repo.lastSyncedAt)}
                      </p>
                    </CardContent>

                    <CardFooter
                      className="flex items-center justify-between gap-2 border-t pt-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canEdit ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSyncOne(repo.id)}
                          disabled={busy}
                        >
                          <RefreshCw className={`mr-1.5 size-3.5 ${busy ? 'animate-spin' : ''}`} />
                          Sincronizar
                        </Button>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openRepositoryMetrics(repo.id)}
                          disabled={repo.status !== 'READY' && repo.status !== 'SYNCING'}
                        >
                          <BarChart3 className="mr-1.5 size-3.5 text-orange-600 dark:text-orange-400" />
                          Métricas
                        </Button>
                        <Button size="sm" onClick={() => setDetailRepoId(repo.id)}>
                          Detalhes
                        </Button>
                        {canEdit && (
                          <AlertDialog>
                            <AlertDialogTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  disabled={repo.status === 'DELETING'}
                                  aria-label="Apagar repositório"
                                  title="Apagar repositório do disco"
                                >
                                  <Trash2 className="size-4 text-destructive" />
                                </Button>
                              }
                            />
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Apagar repositório do disco?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  O diretório local <code>{repo.localPath}</code> será removido permanentemente do container. O repositório remoto não será afetado.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeleteRepo(repo.id)}>
                                  Apagar do disco
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </CardFooter>
                  </Card>
                )
              })}
            </div>
          )}

          {reposViewMode !== 'table' && filteredLocalRepos.length > 0 && (
            <TablePaginationBar
              total={reposTotal}
              page={repoPage}
              perPage={repoPerPage}
              totalPages={reposTotalPages}
              onPageChange={setRepoPage}
              onPerPageChange={setRepoPerPage}
              disabled={loading}
            />
          )}
        </TabsContent>

        {/* ABA 2: PROVEDORES GIT */}
        <TabsContent value="providers" className="space-y-4">
          <DataListToolbar
            searchValue={providerSearch}
            onSearchChange={setProviderSearch}
            searchPlaceholder="Buscar por nome, slug ou organização..."
            filters={providerFilterDefinitions}
            filterValues={providerFilters}
            onFilterValuesChange={setProviderFilters}
            selectedCount={providerSelection.selectedCount}
            onClearSelection={providerSelection.clearSelection}
            toolbarActions={
              canEdit ? (
                <BulkDeleteActionsMenu
                  selectedCount={providerSelection.selectedCount}
                  singularLabel="provedor Git"
                  pluralLabel="provedores Git"
                  gender="m"
                  confirmDescription={
                    providerSelection.selectedCount === 1
                      ? 'O provedor selecionado e todos os repositórios clonados dele serão removidos do disco e do sistema.'
                      : `Os ${providerSelection.selectedCount} provedores selecionados e todos os repositórios clonados deles serão removidos do disco e do sistema.`
                  }
                  onConfirmDelete={handleBulkDeleteProviders}
                />
              ) : undefined
            }
          />

          {providersViewMode === 'table' ? (
            <Card>
              <CardHeader>
                <CardTitle>Provedores Git Conectados</CardTitle>
                <CardDescription>
                  Clique em um provedor para visualizar detalhes da instalação, permissões concedidas e testar conectividade.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={providerSelection.allVisibleSelected}
                          indeterminate={providerSelection.someVisibleSelected}
                          onCheckedChange={() => providerSelection.toggleAllVisible()}
                          disabled={loading || filteredProviders.length === 0}
                          aria-label="Selecionar todos os provedores Git listados"
                        />
                      </TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Organização / Conta</TableHead>
                      <TableHead>Repositórios</TableHead>
                      <TableHead>Último Teste</TableHead>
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
                          {isFilteringProviders && allProvidersCatalog.length > 0
                            ? 'Nenhum provedor Git encontrado para a busca ou filtros aplicados.'
                            : 'Nenhum provedor Git conectado ainda. Clique em "Conectar Provedor".'}
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredProviders.map((prov) => (
                        <TableRow
                          key={prov.id}
                          data-state={providerSelection.isSelected(prov.id) ? 'selected' : undefined}
                          className="cursor-pointer hover:bg-muted/50"
                          onClick={() => setDetailProviderId(prov.id)}
                        >
                          <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={providerSelection.isSelected(prov.id)}
                              onCheckedChange={(checked) =>
                                providerSelection.toggleOne(prov.id, Boolean(checked))
                              }
                              aria-label={`Selecionar provedor ${prov.name}`}
                            />
                          </TableCell>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-2">
                              <PlugZap className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
                              <span>{prov.name}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {getProviderTypeLabel(prov.providerType, providerTypes)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {prov.accountLogin || '—'}
                          </TableCell>
                          <TableCell className="text-sm">
                            {prov.repositoryCount} local(is)
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDateTime(prov.lastTestedAt)}
                          </TableCell>
                          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex justify-end gap-1.5">
                              {canEdit && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleTestProvider(prov.id)}
                                  disabled={testingProviderId === prov.id}
                                >
                                  {testingProviderId === prov.id ? (
                                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                  ) : (
                                    <PlugZap className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
                                  )}
                                  Testar
                                </Button>
                              )}
                              <Button size="sm" onClick={() => setDetailProviderId(prov.id)}>
                                Detalhes
                              </Button>
                              {canEdit && (
                                <AlertDialog>
                                  <AlertDialogTrigger
                                    render={
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Remover provedor"
                                        title="Remover provedor"
                                      >
                                        <Trash2 className="size-4 text-destructive" />
                                      </Button>
                                    }
                                  />
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>Remover provedor Git?</AlertDialogTitle>
                                      <AlertDialogDescription>
                                        O provedor <strong>{prov.name}</strong> e todos os{' '}
                                        <strong>{prov.repositoryCount}</strong> repositório(s) clonados dele serão removidos do disco e do sistema.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction onClick={() => handleDeleteProvider(prov.id)}>
                                        Remover
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>

                <TablePaginationBar
                  total={providersTotal}
                  page={providerPage}
                  perPage={providerPerPage}
                  totalPages={providersTotalPages}
                  onPageChange={setProviderPage}
                  onPerPageChange={setProviderPerPage}
                  disabled={loading}
                />
              </CardContent>
            </Card>
          ) : loading ? (
            <LoadingState />
          ) : filteredProviders.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {isFilteringProviders && providers.length > 0
                  ? 'Nenhum provedor Git encontrado para a busca ou filtros aplicados.'
                  : 'Nenhum provedor Git conectado ainda. Clique em "Conectar Provedor".'}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredProviders.map((prov) => (
                <Card
                  key={prov.id}
                  className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                    providerSelection.isSelected(prov.id) ? 'ring-2 ring-primary/40' : ''
                  }`}
                  onClick={() => setDetailProviderId(prov.id)}
                >
                  <CardHeader className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <div onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={providerSelection.isSelected(prov.id)}
                            onCheckedChange={(checked) =>
                              providerSelection.toggleOne(prov.id, Boolean(checked))
                            }
                            aria-label={`Selecionar provedor ${prov.name}`}
                          />
                        </div>
                        <PlugZap className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
                        <CardTitle className="truncate text-base">{prov.name}</CardTitle>
                      </div>
                      <Badge variant="outline" className="shrink-0">
                        {getProviderTypeLabel(prov.providerType, providerTypes)}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs">
                      {prov.accountLogin
                        ? `${prov.accountLogin} (${prov.accountType || 'Org'})`
                        : 'Organização conectada'}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-1 text-xs text-muted-foreground">
                    <p>{prov.repositoryCount} repositório(s) baixado(s)</p>
                    <p>Último teste: {formatDateTime(prov.lastTestedAt)}</p>
                  </CardContent>

                  <CardFooter
                    className="flex items-center justify-between gap-2 border-t pt-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canEdit ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleTestProvider(prov.id)}
                        disabled={testingProviderId === prov.id}
                      >
                        {testingProviderId === prov.id ? (
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
                        )}
                        Testar
                      </Button>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" onClick={() => setDetailProviderId(prov.id)}>
                        Detalhes
                      </Button>
                      {canEdit && (
                        <AlertDialog>
                          <AlertDialogTrigger
                            render={
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Remover provedor"
                                title="Remover provedor"
                              >
                                <Trash2 className="size-4 text-destructive" />
                              </Button>
                            }
                          />
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Remover provedor Git?</AlertDialogTitle>
                              <AlertDialogDescription>
                                O provedor <strong>{prov.name}</strong> e todos os{' '}
                                <strong>{prov.repositoryCount}</strong> repositório(s) clonados dele serão removidos do disco e do sistema.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteProvider(prov.id)}>
                                Remover
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}

          {providersViewMode !== 'table' && filteredProviders.length > 0 && (
            <TablePaginationBar
              total={providersTotal}
              page={providerPage}
              perPage={providerPerPage}
              totalPages={providersTotalPages}
              onPageChange={setProviderPage}
              onPerPageChange={setProviderPerPage}
              disabled={loading}
            />
          )}
        </TabsContent>
      </Tabs>

      {/* Dialog: Detalhes do Repositório (lista -> clica -> detalhes) */}
      <Dialog
        open={Boolean(detailRepo)}
        onOpenChange={(open) => {
          if (!open) setDetailRepoId(null)
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          {detailRepo && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-6">
                  <FolderGit2 className="size-5 text-orange-600 dark:text-orange-400" />
                  <DialogTitle>{detailRepo.fullName}</DialogTitle>
                  {renderRepoStatusBadge(detailRepo.status)}
                </div>
                <DialogDescription>
                  {detailRepo.description || 'Repositório clonado localmente para uso nas automações.'}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Caminho no Container</Label>
                  <div className="flex items-center gap-2">
                    <Input readOnly value={detailRepo.localPath} className="font-mono text-xs" />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => handleCopyPath(detailRepo.localPath)}
                      title="Copiar caminho"
                    >
                      {copiedPath === detailRepo.localPath ? (
                        <Check className="size-4 text-emerald-600" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="grid gap-3 rounded-lg border bg-muted/30 p-3.5 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Provedor Git</p>
                    <p className="font-medium">{detailRepo.gitProvider?.name || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Visibilidade / Linguagem</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-xs">
                        {detailRepo.isPrivate ? 'Privado' : 'Público'}
                      </Badge>
                      {detailRepo.language && (
                        <Badge variant="secondary" className="text-xs">
                          {detailRepo.language}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Branch Padrão</p>
                    <p className="font-mono text-xs font-medium">{detailRepo.defaultBranch}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Espaço em Disco</p>
                    <p className="font-mono text-xs font-medium">
                      {formatBytes(detailRepo.diskSizeBytes)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Slug (variáveis de prompt)</p>
                    <p className="font-mono text-xs">{detailRepo.slug}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Última Sincronização</p>
                    <p className="text-xs">{formatDateTime(detailRepo.lastSyncedAt)}</p>
                  </div>
                </div>

                {detailRepo.lastCommitSha && (
                  <div className="space-y-1 rounded-lg border p-3 text-xs">
                    <p className="text-muted-foreground">Último Commit Local</p>
                    <p className="font-mono font-medium">{detailRepo.lastCommitSha}</p>
                    {detailRepo.lastCommitMessage && (
                      <p className="text-muted-foreground">{detailRepo.lastCommitMessage}</p>
                    )}
                  </div>
                )}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                {detailRepo.webUrl && (
                  <a
                    href={detailRepo.webUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mr-auto inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                  >
                    <ExternalLink className="size-3.5" />
                    Abrir no provedor
                  </a>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    const targetId = detailRepo.id
                    setDetailRepoId(null)
                    openRepositoryMetrics(targetId)
                  }}
                  disabled={
                    detailRepo.status !== 'READY' && detailRepo.status !== 'SYNCING'
                  }
                >
                  <BarChart3 className="mr-1.5 size-4 text-orange-600 dark:text-orange-400" />
                  Métricas do Projeto
                </Button>
                {canEdit && (
                  <>
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            type="button"
                            variant="outline"
                            className="text-destructive hover:text-destructive"
                            disabled={detailRepo.status === 'DELETING'}
                          >
                            <Trash2 className="mr-1.5 size-4" />
                            Apagar do disco
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Apagar repositório do disco?</AlertDialogTitle>
                          <AlertDialogDescription>
                            O diretório local <code>{detailRepo.localPath}</code> será removido permanentemente do container. O repositório remoto não será afetado.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDeleteRepo(detailRepo.id)}>
                            Apagar do disco
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                    <Button
                      type="button"
                      onClick={() => handleSyncOne(detailRepo.id)}
                      disabled={['PENDING', 'CLONING', 'SYNCING', 'DELETING'].includes(
                        detailRepo.status,
                      )}
                    >
                      <RefreshCw className="mr-1.5 size-4" />
                      Sincronizar agora
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog: Detalhes do Provedor Git (lista -> clica -> detalhes) */}
      <Dialog
        open={Boolean(detailProvider)}
        onOpenChange={(open) => {
          if (!open) setDetailProviderId(null)
        }}
      >
        <DialogContent className="sm:max-w-xl">
          {detailProvider && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-6">
                  <PlugZap className="size-5 text-sky-600 dark:text-sky-400" />
                  <DialogTitle>{detailProvider.name}</DialogTitle>
                  <Badge variant="outline">
                    {getProviderTypeLabel(detailProvider.providerType, providerTypes)}
                  </Badge>
                </div>
                <DialogDescription>
                  Detalhes da instalação e permissões concedidas ao aplicativo.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="grid gap-3 rounded-lg border bg-muted/30 p-3.5 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Organização / Conta</p>
                    <p className="font-medium">
                      {detailProvider.accountLogin || '—'}
                      {detailProvider.accountType ? ` (${detailProvider.accountType})` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Repositórios Locais</p>
                    <p className="font-medium">{detailProvider.repositoryCount}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">App ID</p>
                    <p className="font-mono text-xs">
                      {detailProvider.config?.appId ? String(detailProvider.config.appId) : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Installation ID</p>
                    <p className="font-mono text-xs">
                      {detailProvider.config?.installationId
                        ? String(detailProvider.config.installationId)
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Último Teste</p>
                    <p className="text-xs">{formatDateTime(detailProvider.lastTestedAt)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Cadastrado em</p>
                    <p className="text-xs">{formatDateTime(detailProvider.createdAt)}</p>
                  </div>
                </div>

                {Boolean(
                  detailProvider.config?.permissions &&
                    typeof detailProvider.config.permissions === 'object' &&
                    Object.keys(detailProvider.config.permissions as Record<string, string>)
                      .length > 0,
                ) && (
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">
                        Permissões concedidas na instalação
                      </Label>
                      <div className="flex flex-wrap gap-1.5 rounded-lg border p-3">
                        {Object.entries(
                          detailProvider.config.permissions as Record<string, string>,
                        ).map(([scope, level]) => (
                          <Badge key={scope} variant="secondary" className="font-mono text-[11px]">
                            {scope}: {level}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                {canEdit && (
                  <>
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            type="button"
                            variant="outline"
                            className="mr-auto text-destructive hover:text-destructive"
                          >
                            <Trash2 className="mr-1.5 size-4" />
                            Remover
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remover provedor Git?</AlertDialogTitle>
                          <AlertDialogDescription>
                            O provedor <strong>{detailProvider.name}</strong> e todos os{' '}
                            <strong>{detailProvider.repositoryCount}</strong> repositório(s) clonados dele serão removidos do disco e do sistema.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDeleteProvider(detailProvider.id)}>
                            Remover
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleTestProvider(detailProvider.id)}
                      disabled={testingProviderId === detailProvider.id}
                    >
                      {testingProviderId === detailProvider.id ? (
                        <Loader2 className="mr-1.5 size-4 animate-spin" />
                      ) : (
                        <PlugZap className="mr-1.5 size-4" />
                      )}
                      Testar Conexão
                    </Button>
                    <Button
                      type="button"
                      onClick={() => {
                        const id = detailProvider.id
                        setDetailProviderId(null)
                        openAddReposModal(id)
                      }}
                    >
                      <Download className="mr-1.5 size-4" />
                      Trazer Repositórios
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog: Conectar Provedor Git */}
      <Dialog open={providerModalOpen} onOpenChange={setProviderModalOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <form onSubmit={handleSaveProvider}>
            <DialogHeader>
              <DialogTitle>Conectar Provedor Git</DialogTitle>
              <DialogDescription>
                Configure um aplicativo interno da organização para acesso seguro via tokens efêmeros.
              </DialogDescription>
            </DialogHeader>

            <div className="my-4 space-y-4">
              <div className="space-y-1.5">
                <Label>Tipo de Provedor</Label>
                <Select
                  value={selectedProviderType}
                  onValueChange={(val) => setSelectedProviderType(val as GitProviderType)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {getProviderTypeLabel(selectedProviderType, providerTypes)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {providerTypes.map((pt) => (
                      <SelectItem key={pt.type} value={pt.type}>
                        {pt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2.5 rounded-lg border bg-muted/30 p-3.5 text-xs">
                <p className="font-semibold text-foreground">
                  Configuração recomendada no GitHub App interno
                </p>
                <ul className="list-disc space-y-1.5 pl-4 text-muted-foreground">
                  <li>
                    <strong className="text-foreground">Visibilidade:</strong> crie o app como privado (<em>Only on this account</em>) na sua organização.
                  </li>
                  <li>
                    <strong className="text-foreground">Contents:</strong> <code className="rounded bg-muted px-1">Read-only</code> (ou <code className="rounded bg-muted px-1">Read &amp; Write</code> se alguma automação precisar fazer push).
                  </li>
                  <li>
                    <strong className="text-foreground">Pull requests &amp; Actions:</strong> <code className="rounded bg-muted px-1">Read-only</code> para investigar PRs e logs de builds.
                  </li>
                  <li>
                    <strong className="text-foreground">Metadata:</strong> <code className="rounded bg-muted px-1">Read-only</code> (obrigatório).
                  </li>
                  <li>
                    Instale o App nos repositórios desejados da organização e gere uma <strong className="text-foreground">Private Key (.pem)</strong>.
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="gh-app-id">App ID</Label>
                <Input
                  id="gh-app-id"
                  value={appId}
                  onChange={(e) => setAppId(e.target.value)}
                  placeholder="Ex.: 123456"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="gh-private-key">Private Key (.pem)</Label>
                  <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-primary hover:underline">
                    <Upload className="size-3.5" />
                    Carregar arquivo .pem
                    <input
                      type="file"
                      accept=".pem,.key,text/plain"
                      className="hidden"
                      onChange={handlePemFileUpload}
                    />
                  </label>
                </div>
                <Textarea
                  id="gh-private-key"
                  value={privateKey}
                  onChange={(e) => setPrivateKey(e.target.value)}
                  placeholder="-----BEGIN RSA PRIVATE KEY-----&#10;...&#10;-----END RSA PRIVATE KEY-----"
                  rows={5}
                  className="font-mono text-xs"
                  required
                />
              </div>

              <div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleDiscoverInstallations}
                  disabled={discovering}
                  className="w-full"
                >
                  {discovering ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <PlugZap className="mr-2 size-4" />
                  )}
                  Validar credenciais e buscar instalações
                </Button>
              </div>

              {installations.length > 0 && (
                <div className="space-y-3 rounded-lg border bg-muted/30 p-3.5">
                  <div className="space-y-1.5">
                    <Label>Instalação / Organização encontrada</Label>
                    <Select
                      value={selectedInstallationId}
                      onValueChange={(val) => {
                        if (!val) return
                        setSelectedInstallationId(val)
                        const found = installations.find((i) => i.installationId === val)
                        if (found) {
                          setProviderName(`GitHub — ${found.accountLogin}`)
                        }
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Selecione a instalação">
                          {selectedInstallation
                            ? `${selectedInstallation.accountLogin} (${selectedInstallation.accountType}) — ID ${selectedInstallation.installationId}`
                            : 'Selecione a instalação'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {installations.map((inst) => (
                          <SelectItem key={inst.installationId} value={inst.installationId}>
                            {inst.accountLogin} ({inst.accountType}) — ID {inst.installationId}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="prov-name">Nome de exibição no Trigger Ops</Label>
                    <Input
                      id="prov-name"
                      value={providerName}
                      onChange={(e) => setProviderName(e.target.value)}
                      placeholder="Ex.: GitHub — Minha Organização"
                      required
                    />
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProviderModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingProvider || !selectedInstallationId}>
                {savingProvider ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  'Salvar Provedor'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Adicionar Repositórios (largo e apenas para novos repositórios) */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="flex max-h-[88vh] flex-col sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Adicionar Repositórios de Código</DialogTitle>
            <DialogDescription>
              Marque os novos repositórios que deseja clonar no container. Para remover repositórios existentes, use o botão Apagar na listagem principal.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2 py-2">
            {providers.length > 1 && (
              <Select
                value={addProviderId}
                onValueChange={(val) => {
                  if (!val) return
                  setAddProviderId(val)
                  void loadRemoteForProvider(val)
                }}
              >
                <SelectTrigger className="w-60">
                  <SelectValue placeholder="Provedor Git">
                    {selectedAddProvider?.name || 'Selecione o provedor'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {providers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={remoteSearch}
                onChange={(e) => setRemoteSearch(e.target.value)}
                placeholder="Buscar repositório por nome, descrição ou linguagem..."
                className="pl-8"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => addProviderId && loadRemoteForProvider(addProviderId)}
              disabled={loadingRemote}
              title="Recarregar lista remota"
            >
              <RefreshCw className={`size-4 ${loadingRemote ? 'animate-spin' : ''}`} />
            </Button>
          </div>

          <div className="min-h-[320px] flex-1 overflow-y-auto rounded-md border">
            {loadingRemote ? (
              <div className="flex h-72 items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Consultando repositórios no provedor...
              </div>
            ) : filteredRemoteRepos.length === 0 ? (
              <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
                Nenhum repositório encontrado.
              </div>
            ) : (
              <div className="divide-y">
                {filteredRemoteRepos.map((item) => {
                  const checked = item.alreadyAdded || selectedExternalIds.includes(item.externalId)
                  return (
                    <label
                      key={item.externalId}
                      className={`flex items-start gap-3 px-4 py-3 transition-colors ${
                        item.alreadyAdded
                          ? 'cursor-default bg-muted/30 opacity-75'
                          : 'cursor-pointer hover:bg-muted/40'
                      }`}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={item.alreadyAdded}
                        onCheckedChange={() => {
                          if (!item.alreadyAdded) toggleExternalSelection(item.externalId)
                        }}
                        className="mt-1"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">{item.fullName}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {item.isPrivate ? 'Privado' : 'Público'}
                            </Badge>
                            <Badge variant="secondary" className="font-mono text-[10px]">
                              {item.defaultBranch}
                            </Badge>
                            {item.language && (
                              <span className="text-xs text-muted-foreground">
                                {item.language}
                              </span>
                            )}
                          </div>
                          {item.alreadyAdded && (
                            <Badge
                              variant="secondary"
                              className="text-[10px] text-emerald-700 dark:text-emerald-400"
                            >
                              Já baixado
                            </Badge>
                          )}
                        </div>
                        {item.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </label>
                  )
                })}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <div className="mr-auto text-xs text-muted-foreground">
              {selectedExternalIds.length} novo(s) repositório(s) selecionado(s)
            </div>
            <Button type="button" variant="outline" onClick={() => setAddModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleAddSelectedRepositories}
              disabled={addingRepos || selectedExternalIds.length === 0}
            >
              {addingRepos ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Enfileirando...
                </>
              ) : (
                <>
                  <Download className="mr-2 size-4" />
                  Baixar ({selectedExternalIds.length})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
