import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Loader2,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react'
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from '@/components/data-list-toolbar'
import {
  ExecutionBulkActionsMenu,
  ExecutionResolutionBadge,
} from '@/components/execution-resolution'
import {
  hasActiveFilters,
  parseMultiFilterValue,
  serializeMultiFilterValue,
} from '@/lib/list-filters'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ViewModeToggle, useViewMode } from '@/components/view-mode-toggle'
import { LoadingState } from '@/components/loading-state'
import { TablePaginationBar } from '@/components/table-pagination-bar'
import { useAuth } from '@/contexts/auth-context'
import {
  useListStateStore,
  usePersistedListFilters,
} from '@/contexts/list-state-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import {
  api,
  type AutomationItem,
  type ExecutionStatus,
  type ExecutionSummary,
} from '@/lib/api'

export function renderStatusBadge(status: ExecutionStatus) {
  switch (status) {
    case 'SUCCESS':
      return (
        <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-3" /> Sucesso
        </Badge>
      )
    case 'ALERT':
      return (
        <Badge variant="secondary" className="gap-1 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="size-3" /> Alerta
        </Badge>
      )
    case 'RUNNING':
      return (
        <Badge variant="secondary" className="gap-1 text-sky-700 dark:text-sky-400">
          <Loader2 className="size-3 animate-spin" /> Executando
        </Badge>
      )
    case 'QUEUED':
      return (
        <Badge variant="outline" className="gap-1">
          <Clock className="size-3" /> Na fila
        </Badge>
      )
    case 'FAILED':
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircle className="size-3" /> Falha
        </Badge>
      )
    case 'CANCELED':
      return <Badge variant="outline">Cancelada</Badge>
    case 'SKIPPED':
      return <Badge variant="secondary">Ignorada</Badge>
    default:
      return <Badge variant="secondary">{status}</Badge>
  }
}

export const DEFAULT_EXECUTION_STATUSES: ExecutionStatus[] = ['SUCCESS', 'ALERT', 'FAILED']
const DEFAULT_EXECUTION_FILTERS: Record<string, string> = {
  status: serializeMultiFilterValue(DEFAULT_EXECUTION_STATUSES),
}

export function ExecutionsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const listStore = useListStateStore()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'
  const [items, setItems] = useState<ExecutionSummary[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [automations, setAutomations] = useState<AutomationItem[]>([])
  const [viewMode, setViewMode] = useViewMode('executions', 'table')
  const [loading, setLoading] = useState(true)
  const {
    search,
    setSearch,
    filterValues,
    setFilterValues,
    page,
    setPage,
    perPage,
    setPerPage,
    buildDetailNavState,
  } = usePersistedListFilters('executions', DEFAULT_EXECUTION_FILTERS)

  const visibleIds = useMemo(() => items.map((item) => item.id), [items])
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
  } = useRowSelection(visibleIds, 'executions')

  const filterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: 'resolution',
        label: 'Resolução',
        allLabel: 'Todas (em aberto e resolvidas)',
        options: [
          { value: 'OPEN', label: 'Em aberto' },
          { value: 'RESOLVED', label: 'Resolvidas' },
        ],
      },
      {
        key: 'status',
        label: 'Status',
        allLabel: 'Todos os status',
        multiple: true,
        placeholder: 'Adicionar status...',
        options: [
          { value: 'SUCCESS', label: 'Sucesso' },
          { value: 'ALERT', label: 'Alerta' },
          { value: 'FAILED', label: 'Falha' },
          { value: 'RUNNING', label: 'Executando' },
          { value: 'QUEUED', label: 'Na fila' },
          { value: 'CANCELED', label: 'Cancelada' },
          { value: 'SKIPPED', label: 'Ignorada' },
        ],
      },
      {
        key: 'triggerType',
        label: 'Gatilho',
        allLabel: 'Todos os gatilhos',
        options: [
          { value: 'MANUAL', label: 'Manual' },
          { value: 'PLAYGROUND', label: 'Playground' },
          { value: 'CRON', label: 'Agendamento (Cron)' },
          { value: 'WEBHOOK', label: 'Webhook' },
          { value: 'API', label: 'API' },
        ],
      },
      {
        key: 'hasArtifacts',
        label: 'Artefatos',
        allLabel: 'Todas as execuções',
        options: [
          { value: 'WITH_ARTIFACTS', label: 'Com artefatos gerados' },
          { value: 'WITHOUT_ARTIFACTS', label: 'Sem artefatos' },
        ],
      },
      {
        key: 'automationId',
        label: 'Automação',
        allLabel: 'Todas as automações',
        options: [
          { value: '__PLAYGROUND__', label: 'Playground (volátil)' },
          ...automations.map((auto) => ({
            value: auto.id,
            label: auto.name,
          })),
        ],
      },
    ],
    [automations],
  )

  const load = async () => {
    setLoading(true)
    try {
      const hasArtifactsParam =
        filterValues.hasArtifacts === 'WITH_ARTIFACTS'
          ? 'true'
          : filterValues.hasArtifacts === 'WITHOUT_ARTIFACTS'
            ? 'false'
            : undefined
      const isResolvedParam =
        filterValues.resolution === 'RESOLVED'
          ? 'true'
          : filterValues.resolution === 'OPEN'
            ? 'false'
            : undefined
      const selectedStatuses = parseMultiFilterValue(filterValues.status) as ExecutionStatus[]
      const [execRes, autoList] = await Promise.all([
        api.listExecutions({
          automationId: filterValues.automationId || undefined,
          status: selectedStatuses.length > 0 ? selectedStatuses : undefined,
          triggerType: filterValues.triggerType || undefined,
          hasArtifacts: hasArtifactsParam,
          isResolved: isResolvedParam,
          search: search.trim() || undefined,
          page,
          perPage,
        }),
        automations.length === 0
          ? api
              .listAutomations({ perPage: 500 })
              .then((res) => res.items)
              .catch(() => [])
          : Promise.resolve(automations),
      ])
      setItems(execRes.items)
      setTotalItems(execRes.total)
      setTotalPages(execRes.totalPages)
      if (execRes.page !== page) {
        setPage(execRes.page)
      }
      if (automations.length === 0) setAutomations(autoList)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    await api.deleteExecution(id)
    removeSelected(id)
    listStore?.removeSelectedFromList('dashboard_executions', id)
    await load()
  }

  const handleBulkActionCompleted = async (
    action: 'resolved' | 'reopened' | 'deleted',
    ids: string[],
  ) => {
    if (action === 'deleted') {
      removeManySelected(ids)
      listStore?.removeManySelectedFromList('dashboard_executions', ids)
    } else {
      clearSelection()
    }
    await load()
  }

  const openExecutionDetail = (id: string, tab?: 'artifacts') => {
    const target = tab ? `/executions/${id}?tab=${tab}` : `/executions/${id}`
    navigate(target, {
      state: buildDetailNavState('/executions', 'Execuções'),
    })
  }

  const openPlatformMetrics = () => {
    navigate('/executions/metrics', {
      state: buildDetailNavState('/executions', 'Execuções'),
    })
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void load()
    }, 150)
    return () => clearTimeout(timer)
  }, [filterValues, search, page, perPage])

  const isFiltering = Boolean(search.trim() || hasActiveFilters(filterValues))
  const totalCols = canEdit ? 10 : 9

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Execuções</h1>
          <p className="text-sm text-muted-foreground">
            Histórico completo de execuções manuais, via API, cron e webhooks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          <Button
            variant="outline"
            size="sm"
            onClick={openPlatformMetrics}
            title="Abrir tela analítica com métricas de modelos, automações, artefatos, pendências e horários do Trigger Ops"
          >
            <BarChart3 className="mr-1.5 size-4 text-teal-600 dark:text-teal-400" />
            Métricas
          </Button>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`mr-2 size-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </div>

      <DataListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por automação, slug ou ID..."
        filters={filterDefinitions}
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        selectedCount={selectedCount}
        onClearSelection={clearSelection}
        toolbarActions={
          canEdit ? (
            <ExecutionBulkActionsMenu
              selectedIds={selectedIds}
              visibleItems={items}
              onCompleted={handleBulkActionCompleted}
            />
          ) : undefined
        }
      />

      {viewMode === 'table' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Histórico recente</CardTitle>
            <CardDescription>Clique em uma execução para ver logs, resposta da IA e entregas.</CardDescription>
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
                      disabled={loading || items.length === 0}
                      aria-label="Selecionar todas as execuções listadas"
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
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={totalCols}>
                      <LoadingState compact />
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={totalCols}
                      className="text-center text-sm text-muted-foreground"
                    >
                      {isFiltering
                        ? 'Nenhuma execução encontrada para a busca ou filtros aplicados.'
                        : 'Nenhuma execução registrada ainda.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => {
                    const artCount = item.artifactsCount ?? 0
                    return (
                      <TableRow
                        key={item.id}
                        data-state={isSelected(item.id) ? 'selected' : undefined}
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => openExecutionDetail(item.id)}
                      >
                        <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={isSelected(item.id)}
                            onCheckedChange={(checked) => toggleOne(item.id, Boolean(checked))}
                            aria-label={`Selecionar execução de ${item.automationName}`}
                          />
                        </TableCell>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            <History className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <div>
                              <div>{item.automationName}</div>
                              {item.automationSlug && (
                                <div className="font-mono text-xs font-normal text-muted-foreground">
                                  {item.automationSlug}
                                </div>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{renderStatusBadge(item.status)}</TableCell>
                        <TableCell>
                          <ExecutionResolutionBadge
                            isResolved={item.isResolved}
                            resolvedAt={item.resolvedAt}
                            resolvedBy={item.resolvedBy}
                          />
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {artCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => openExecutionDetail(item.id, 'artifacts')}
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
                          <Badge variant="outline">{item.triggerType}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {item.aiProviderUsed
                            ? `${item.aiProviderUsed} · ${item.aiModelUsed || 'padrão'}`
                            : 'Script puro'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {item.durationMs !== null ? `${(item.durationMs / 1000).toFixed(1)}s` : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(item.createdAt).toLocaleString('pt-BR')}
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
                                    O registro da execução de <strong>{item.automationName}</strong> será removido do histórico visível.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleDelete(item.id)}>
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
              total={totalItems}
              page={page}
              perPage={perPage}
              totalPages={totalPages}
              onPageChange={setPage}
              onPerPageChange={setPerPage}
              disabled={loading}
            />
          </CardContent>
        </Card>
      ) : loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {isFiltering
              ? 'Nenhuma execução encontrada para a busca ou filtros aplicados.'
              : 'Nenhuma execução registrada ainda.'}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const artCount = item.artifactsCount ?? 0
            return (
              <Card
                key={item.id}
                className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                  isSelected(item.id) ? 'ring-2 ring-primary/40' : ''
                }`}
                onClick={() => openExecutionDetail(item.id)}
              >
                <CardHeader className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected(item.id)}
                          onCheckedChange={(checked) => toggleOne(item.id, Boolean(checked))}
                          aria-label={`Selecionar execução de ${item.automationName}`}
                        />
                      </div>
                      <History className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <CardTitle className="text-base">{item.automationName}</CardTitle>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {renderStatusBadge(item.status)}
                      <ExecutionResolutionBadge
                        isResolved={item.isResolved}
                        resolvedAt={item.resolvedAt}
                        resolvedBy={item.resolvedBy}
                      />
                    </div>
                  </div>
                  <CardDescription className="space-y-0.5 text-xs">
                    {item.automationSlug && (
                      <div className="font-mono">{item.automationSlug}</div>
                    )}
                    <div>{new Date(item.createdAt).toLocaleString('pt-BR')}</div>
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline">{item.triggerType}</Badge>
                    <Badge variant="secondary">
                      {item.aiProviderUsed
                        ? `${item.aiProviderUsed} · ${item.aiModelUsed || 'padrão'}`
                        : 'Script puro'}
                    </Badge>
                    {artCount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          openExecutionDetail(item.id, 'artifacts')
                        }}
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
                    )}
                  </div>
                  <p>
                    Duração: {item.durationMs !== null ? `${(item.durationMs / 1000).toFixed(1)}s` : '—'}
                  </p>
                </CardContent>
                {canEdit && (
                  <CardFooter
                    className="justify-end border-t pt-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive"
                            aria-label="Remover execução"
                          >
                            <Trash2 className="mr-1.5 size-3.5" />
                            Remover
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remover execução do histórico?</AlertDialogTitle>
                          <AlertDialogDescription>
                            O registro da execução de <strong>{item.automationName}</strong> será removido do histórico visível.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(item.id)}>
                            Remover
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </CardFooter>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {viewMode !== 'table' && items.length > 0 && (
        <TablePaginationBar
          total={totalItems}
          page={page}
          perPage={perPage}
          totalPages={totalPages}
          onPageChange={setPage}
          onPerPageChange={setPerPage}
          disabled={loading}
        />
      )}
    </div>
  )
}
