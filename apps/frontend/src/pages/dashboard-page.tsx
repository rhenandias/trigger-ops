import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Bot,
  ExternalLink,
  FileCode2,
  FileText,
  FolderGit2,
  History,
  KeyRound,
  MessageSquare,
  Trash2,
} from 'lucide-react'
import { SelectionCountBadge } from '@/components/data-list-toolbar'
import {
  ExecutionBulkActionsMenu,
  ExecutionResolutionBadge,
} from '@/components/execution-resolution'
import { LoadingState } from '@/components/loading-state'
import { TablePaginationBar } from '@/components/table-pagination-bar'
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
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/contexts/auth-context'
import {
  useListStateStore,
  usePersistedTablePagination,
} from '@/contexts/list-state-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import { api, type ExecutionSummary } from '@/lib/api'
import {
  DEFAULT_EXECUTION_STATUSES,
  renderStatusBadge,
} from '@/pages/executions-page'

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

export function DashboardPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const listStore = useListStateStore()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'

  const [automationsCount, setAutomationsCount] = useState(0)
  const [credsCount, setCredsCount] = useState(0)
  const [reposCount, setReposCount] = useState(0)
  const [reposDiskBytes, setReposDiskBytes] = useState(0)
  const [providersCount, setProvidersCount] = useState(0)
  const [channelsCount, setChannelsCount] = useState(0)
  const [artifactsCount, setArtifactsCount] = useState(0)
  const [publicArtifactsCount, setPublicArtifactsCount] = useState(0)
  const [openAttentionCount, setOpenAttentionCount] = useState(0)
  const [resolvedExecsCount, setResolvedExecsCount] = useState(0)
  const [recentExecs, setRecentExecs] = useState<ExecutionSummary[]>([])
  const [execsTotal, setExecsTotal] = useState(0)
  const [execsTotalPages, setExecsTotalPages] = useState(1)
  const [loadingStats, setLoadingStats] = useState(true)
  const [loadingExecs, setLoadingExecs] = useState(true)

  const {
    page,
    setPage,
    perPage,
    setPerPage,
    buildDetailNavState,
  } = usePersistedTablePagination('dashboard_executions')

  const visibleIds = useMemo(() => recentExecs.map((ex) => ex.id), [recentExecs])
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
  } = useRowSelection(visibleIds, 'dashboard_executions')

  const loadStats = useCallback(async () => {
    setLoadingStats(true)
    try {
      const [
        activeAutomations,
        creds,
        reposRes,
        providers,
        activeChannels,
        allArtifacts,
        publicArtifacts,
        openExecsRes,
        resolvedExecsRes,
      ] = await Promise.all([
        api.listAutomations({ status: 'ENABLED', perPage: 1 }).catch(() => ({ total: 0 })),
        api.listCredentials({ perPage: 1 }).catch(() => ({ total: 0 })),
        api.listRepositories({ perPage: 1 }).catch(() => ({
          items: [],
          total: 0,
          page: 1,
          perPage: 1,
          totalPages: 1,
          summary: { totalCount: 0, readyCount: 0, totalDiskBytes: 0, baseDir: '/data/repos' },
        })),
        api.listAiProviders({ perPage: 500 }).catch(() => ({ items: [] })),
        api.listChannels({ status: 'ENABLED', perPage: 1 }).catch(() => ({ total: 0 })),
        api.listArtifacts({ perPage: 1 }).catch(() => ({ total: 0 })),
        api.listArtifacts({ isPublic: 'true', perPage: 1 }).catch(() => ({ total: 0 })),
        api
          .listExecutions({
            status: DEFAULT_EXECUTION_STATUSES,
            isResolved: 'false',
            perPage: 1,
          })
          .catch(() => ({ total: 0 })),
        api
          .listExecutions({
            status: DEFAULT_EXECUTION_STATUSES,
            isResolved: 'true',
            perPage: 1,
          })
          .catch(() => ({ total: 0 })),
      ])
      setAutomationsCount(activeAutomations.total)
      setCredsCount(creds.total)
      setReposCount(reposRes.summary.totalCount)
      setReposDiskBytes(reposRes.summary.totalDiskBytes)
      setProvidersCount(providers.items.filter((p) => p.status?.authenticated).length)
      setChannelsCount(activeChannels.total)
      setArtifactsCount(allArtifacts.total)
      setPublicArtifactsCount(publicArtifacts.total)
      setOpenAttentionCount(openExecsRes.total)
      setResolvedExecsCount(resolvedExecsRes.total)
    } finally {
      setLoadingStats(false)
    }
  }, [])

  const loadExecutions = useCallback(async () => {
    setLoadingExecs(true)
    try {
      const execsRes = await api
        .listExecutions({
          status: DEFAULT_EXECUTION_STATUSES,
          page,
          perPage,
        })
        .catch(() => ({
          items: [] as ExecutionSummary[],
          total: 0,
          page: 1,
          perPage,
          totalPages: 1,
        }))
      setRecentExecs(execsRes.items)
      setExecsTotal(execsRes.total)
      setExecsTotalPages(execsRes.totalPages)
      if (execsRes.page !== page) {
        setPage(execsRes.page)
      }
    } finally {
      setLoadingExecs(false)
    }
  }, [page, perPage, setPage])

  const loadDashboard = useCallback(async () => {
    await Promise.all([loadStats(), loadExecutions()])
  }, [loadStats, loadExecutions])

  useEffect(() => {
    void loadStats()
  }, [loadStats])

  useEffect(() => {
    void loadExecutions()
  }, [loadExecutions])

  const openExecutionDetail = (id: string, tab?: 'artifacts') => {
    const target = tab ? `/executions/${id}?tab=${tab}` : `/executions/${id}`
    navigate(target, {
      state: buildDetailNavState('/', 'Dashboard'),
    })
  }

  const handleDeleteExecution = async (id: string) => {
    await api.deleteExecution(id)
    removeSelected(id)
    listStore?.removeSelectedFromList('executions', id)
    await loadDashboard()
  }

  const handleBulkActionCompleted = async (
    action: 'resolved' | 'reopened' | 'deleted',
    ids: string[],
  ) => {
    if (action === 'deleted') {
      removeManySelected(ids)
      listStore?.removeManySelectedFromList('executions', ids)
    } else {
      clearSelection()
    }
    await loadDashboard()
  }

  const totalCols = canEdit ? 10 : 9
  const loading = loadingStats

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Visão Geral</h1>
          <p className="text-sm text-muted-foreground">
            Estado atual da plataforma Trigger Ops — orquestração de agentes e gatilhos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href="/api/docs" target="_blank" rel="noreferrer" />}
          >
            <ExternalLink className="mr-2 size-4 text-sky-600 dark:text-sky-400" />
            Swagger API
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/automations')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Automações Ativas</CardTitle>
            <FileCode2 className="size-4 text-violet-600 dark:text-violet-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{automationsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Prontas para execução</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/credentials')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Credenciais no Hub</CardTitle>
            <KeyRound className="size-4 text-amber-600 dark:text-amber-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{credsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Criptografadas (AES-256-GCM)</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/repositories')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Repositórios</CardTitle>
            <FolderGit2 className="size-4 text-orange-600 dark:text-orange-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{reposCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {reposCount > 0 ? `${formatBytes(reposDiskBytes)} em disco` : 'Clonados no container'}
            </p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/providers')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Provedores de IA</CardTitle>
            <Bot className="size-4 text-indigo-600 dark:text-indigo-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{providersCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Autenticados no host</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/channels')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Canais Ativos</CardTitle>
            <MessageSquare className="size-4 text-cyan-600 dark:text-cyan-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{channelsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Destinos de notificação</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/executions')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Execuções Recentes</CardTitle>
            <History className="size-4 text-emerald-600 dark:text-emerald-400" />
          </CardHeader>
          <CardContent>
            {loadingExecs ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{execsTotal.toLocaleString('pt-BR')}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Últimas execuções registradas</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/artifacts')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Artefatos</CardTitle>
            <FileText className="size-4 text-fuchsia-600 dark:text-fuchsia-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{artifactsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {artifactsCount > 0
                ? `${publicArtifactsCount} público(s) · ${artifactsCount - publicArtifactsCount} privado(s)`
                : 'Documentos Markdown gerados'}
            </p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() =>
            navigate('/executions/metrics', {
              state: buildDetailNavState('/', 'Dashboard'),
            })
          }
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Métricas do Sistema</CardTitle>
            <BarChart3 className="size-4 text-teal-600 dark:text-teal-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-24" />
            ) : (
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-2xl font-semibold">
                  {openAttentionCount.toLocaleString('pt-BR')}
                </span>
                <span className="text-xs text-muted-foreground">em aberto</span>
              </div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {resolvedExecsCount.toLocaleString('pt-BR')} resolvida(s) · Modelos, horários e fluxos
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Últimas Execuções</CardTitle>
            <CardDescription>
              Acompanhe execuções manuais, agendadas e via webhook em tempo real.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SelectionCountBadge
              selectedCount={selectedCount}
              onClearSelection={clearSelection}
            />
            {canEdit && selectedCount > 0 && (
              <ExecutionBulkActionsMenu
                selectedIds={selectedIds}
                visibleItems={recentExecs}
                size="sm"
                onCompleted={handleBulkActionCompleted}
              />
            )}
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link to="/executions" />}
            >
              Ver histórico completo
            </Button>
          </div>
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
                    disabled={loadingExecs || recentExecs.length === 0}
                    aria-label="Selecionar todas as execuções recentes"
                  />
                </TableHead>
                <TableHead>Automação</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Resolução</TableHead>
                <TableHead>Artefatos</TableHead>
                <TableHead>Gatilho</TableHead>
                <TableHead>Provedor / Modelo</TableHead>
                <TableHead>Duração</TableHead>
                <TableHead>Data</TableHead>
                {canEdit && <TableHead className="w-12 text-right" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingExecs ? (
                <TableRow>
                  <TableCell colSpan={totalCols}>
                    <LoadingState compact />
                  </TableCell>
                </TableRow>
              ) : recentExecs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={totalCols} className="text-center text-sm text-muted-foreground">
                    Nenhuma execução realizada ainda.
                  </TableCell>
                </TableRow>
              ) : (
                recentExecs.map((ex) => {
                  const artCount = ex.artifactsCount ?? 0
                  return (
                    <TableRow
                      key={ex.id}
                      data-state={isSelected(ex.id) ? 'selected' : undefined}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => openExecutionDetail(ex.id)}
                    >
                      <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected(ex.id)}
                          onCheckedChange={(checked) => toggleOne(ex.id, Boolean(checked))}
                          aria-label={`Selecionar execução de ${ex.automationName}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <History className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <div>
                            <div>{ex.automationName}</div>
                            {ex.automationSlug && (
                              <div className="font-mono text-xs font-normal text-muted-foreground">
                                {ex.automationSlug}
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{renderStatusBadge(ex.status)}</TableCell>
                      <TableCell>
                        <ExecutionResolutionBadge
                          isResolved={ex.isResolved}
                          resolvedAt={ex.resolvedAt}
                          resolvedBy={ex.resolvedBy}
                        />
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        {artCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => openExecutionDetail(ex.id, 'artifacts')}
                            title="Abrir aba de artefatos desta execução"
                            className="inline-flex items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Badge
                              variant="secondary"
                              className="cursor-pointer gap-1 text-fuchsia-700 transition-colors hover:bg-fuchsia-500/20 dark:text-fuchsia-400"
                            >
                              <FileText className="size-3" />
                              {artCount} {artCount === 1 ? 'artefato' : 'artefatos'}
                            </Badge>
                          </button>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{ex.triggerType}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {ex.aiProviderUsed
                          ? `${ex.aiProviderUsed} · ${ex.aiModelUsed || 'padrão'}`
                          : 'Script puro'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {ex.durationMs !== null ? `${(ex.durationMs / 1000).toFixed(1)}s` : '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(ex.createdAt).toLocaleString('pt-BR')}
                      </TableCell>
                      {canEdit && (
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <AlertDialog>
                            <AlertDialogTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Remover execução"
                                  title="Remover execução"
                                >
                                  <Trash2 className="size-4 text-destructive" />
                                </Button>
                              }
                            />
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Remover execução do histórico?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  O registro da execução de <strong>{ex.automationName}</strong> será removido do histórico visível.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeleteExecution(ex.id)}>
                                  Remover
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>

          <TablePaginationBar
            total={execsTotal}
            page={page}
            perPage={perPage}
            totalPages={execsTotalPages}
            onPageChange={setPage}
            onPerPageChange={setPerPage}
            disabled={loadingExecs}
          />
        </CardContent>
      </Card>
    </div>
  )
}
