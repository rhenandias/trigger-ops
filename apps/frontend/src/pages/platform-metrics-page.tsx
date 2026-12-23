import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  FileCode2,
  History,
} from 'lucide-react'
import { PlatformMetricsDashboard } from '@/components/platform-metrics-dashboard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toastError } from '@/components/ui/toast'
import {
  resolveBackNavigation,
  useListStateStore,
} from '@/contexts/list-state-context'
import {
  api,
  type PlatformMetricsResponse,
  type PlatformMetricsSourceScope,
} from '@/lib/api'
import { serializeMultiFilterValue } from '@/lib/list-filters'
import { DEFAULT_EXECUTION_STATUSES } from '@/pages/executions-page'

export function PlatformMetricsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const listStore = useListStateStore()

  const backNav = useMemo(
    () => resolveBackNavigation(location.state, '/executions', 'Execuções'),
    [location.state],
  )

  const browserTimezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo'
    } catch {
      return 'America/Sao_Paulo'
    }
  }, [])

  const [days, setDays] = useState<number>(90)
  const [sourceScope, setSourceScope] = useState<PlatformMetricsSourceScope>('all')
  const [excludeSkipped, setExcludeSkipped] = useState<boolean>(true)

  const [metrics, setMetrics] = useState<PlatformMetricsResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)

  const loadMetrics = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      try {
        const res = await api.getPlatformMetrics({
          days,
          sourceScope,
          timezone: browserTimezone,
          excludeSkipped,
        })
        setMetrics(res)
      } catch (err) {
        if (!silent) {
          toastError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar métricas do Trigger Ops.',
          )
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [days, sourceScope, browserTimezone, excludeSkipped],
  )

  useEffect(() => {
    void loadMetrics(false)
  }, [loadMetrics])

  const openOpenExecutionsList = () => {
    listStore?.setSnapshot('executions', {
      search: '',
      filterValues: {
        resolution: 'OPEN',
        status: serializeMultiFilterValue(DEFAULT_EXECUTION_STATUSES),
      },
      page: 1,
    })
    navigate('/executions')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2 h-7 px-2 text-xs text-muted-foreground"
              nativeButton={false}
              render={<Link to={backNav.returnPath} state={backNav.returnState} />}
            >
              <ArrowLeft className="mr-1 size-3.5" />
              Voltar para {backNav.returnLabel}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <BarChart3 className="size-6 text-teal-600 dark:text-teal-400" />
            <h1 className="text-2xl font-semibold tracking-tight">
              Métricas do Trigger Ops
            </h1>
            {metrics && (
              <Badge variant="secondary" className="text-xs">
                {metrics.summary.totalExecutions.toLocaleString('pt-BR')} execução(ões) analisada(s)
              </Badge>
            )}
          </div>

          <p className="text-sm text-muted-foreground">
            Uso de modelos, volume de automações, pendências e horários de execução.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {metrics && metrics.summary.openExecutionsCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openOpenExecutionsList}
            >
              <AlertTriangle
                className={`mr-1.5 size-3.5 ${
                  metrics.summary.openCriticalCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              Ver {metrics.summary.openExecutionsCount.toLocaleString('pt-BR')} em aberto
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link to="/executions" />}
          >
            <History className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
            Histórico de Execuções
          </Button>

          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link to="/automations" />}
          >
            <FileCode2 className="mr-1.5 size-3.5 text-violet-600 dark:text-violet-400" />
            Automações
          </Button>
        </div>
      </div>

      <PlatformMetricsDashboard
        metrics={metrics}
        loading={loading}
        refreshing={refreshing}
        days={days}
        onDaysChange={setDays}
        sourceScope={sourceScope}
        onSourceScopeChange={setSourceScope}
        excludeSkipped={excludeSkipped}
        onExcludeSkippedChange={setExcludeSkipped}
        onRefresh={() => void loadMetrics(true)}
        onOpenExecutionsList={openOpenExecutionsList}
        onOpenAutomationsList={() => navigate('/automations')}
        onOpenArtifactsList={() => navigate('/artifacts')}
        onOpenChannelsList={() => navigate('/channels')}
      />
    </div>
  )
}
