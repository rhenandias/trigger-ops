import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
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
import { hasActiveFilters } from '@/lib/list-filters'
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
import { useAuth } from '@/contexts/auth-context'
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
      return <Badge variant="secondary">Ignorada (0 tokens)</Badge>
    default:
      return <Badge variant="secondary">{status}</Badge>
  }
}

export function ExecutionsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'
  const [items, setItems] = useState<ExecutionSummary[]>([])
  const [automations, setAutomations] = useState<AutomationItem[]>([])
  const [viewMode, setViewMode] = useViewMode('executions', 'table')
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterValues, setFilterValues] = useState<Record<string, string>>({})

  const filterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: 'status',
        label: 'Status',
        allLabel: 'Todos os status',
        options: [
          { value: 'SUCCESS', label: 'Sucesso' },
          { value: 'ALERT', label: 'Alerta' },
          { value: 'FAILED', label: 'Falha' },
          { value: 'RUNNING', label: 'Executando' },
          { value: 'QUEUED', label: 'Na fila' },
          { value: 'CANCELED', label: 'Cancelada' },
          { value: 'SKIPPED', label: 'Ignorada (0 tokens)' },
        ],
      },
      {
        key: 'triggerType',
        label: 'Gatilho',
        allLabel: 'Todos os gatilhos',
        options: [
          { value: 'MANUAL', label: 'Manual' },
          { value: 'CRON', label: 'Agendamento (Cron)' },
          { value: 'WEBHOOK', label: 'Webhook' },
          { value: 'API', label: 'API' },
        ],
      },
      {
        key: 'automationId',
        label: 'Automação',
        allLabel: 'Todas as automações',
        options: automations.map((auto) => ({
          value: auto.id,
          label: auto.name,
        })),
      },
    ],
    [automations],
  )

  const load = async () => {
    setLoading(true)
    try {
      const [execList, autoList] = await Promise.all([
        api.listExecutions({
          automationId: filterValues.automationId || undefined,
          status: (filterValues.status as ExecutionStatus | undefined) || undefined,
          triggerType: filterValues.triggerType || undefined,
          search: search.trim() || undefined,
        }),
        automations.length === 0
          ? api.listAutomations().catch(() => [])
          : Promise.resolve(automations),
      ])
      setItems(execList)
      if (automations.length === 0) setAutomations(autoList)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    await api.deleteExecution(id)
    await load()
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void load()
    }, 150)
    return () => clearTimeout(timer)
  }, [filterValues, search])

  const isFiltering = Boolean(search.trim() || hasActiveFilters(filterValues))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Execuções</h1>
          <p className="text-sm text-muted-foreground">
            Histórico completo de execuções manuais, via API, cron e webhooks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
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
                  <TableHead>Automação</TableHead>
                  <TableHead>Status</TableHead>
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
                    <TableCell colSpan={canEdit ? 7 : 6}>
                      <LoadingState compact />
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={canEdit ? 7 : 6}
                      className="text-center text-sm text-muted-foreground"
                    >
                      {isFiltering
                        ? 'Nenhuma execução encontrada para a busca ou filtros aplicados.'
                        : 'Nenhuma execução registrada ainda.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => (
                    <TableRow
                      key={item.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => navigate(`/executions/${item.id}`)}
                    >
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
                  ))
                )}
              </TableBody>
            </Table>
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
          {items.map((item) => (
            <Card
              key={item.id}
              className="flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30"
              onClick={() => navigate(`/executions/${item.id}`)}
            >
              <CardHeader className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <CardTitle className="text-base">{item.automationName}</CardTitle>
                  </div>
                  {renderStatusBadge(item.status)}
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
          ))}
        </div>
      )}
    </div>
  )
}
