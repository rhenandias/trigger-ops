import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  FolderGit2,
  Layers,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { RepositoryMetricsDashboard } from '@/components/repository-metrics-dashboard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toastError, toastSuccess } from '@/components/ui/toast'
import { useAuth } from '@/contexts/auth-context'
import { resolveBackNavigation } from '@/contexts/list-state-context'
import {
  api,
  type MetricsBranchScope,
  type RepositoryMetricsResponse,
} from '@/lib/api'

export function RepositoriesGlobalMetricsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'

  const backNav = useMemo(
    () => resolveBackNavigation(location.state, '/repositories', 'Repositórios de Código'),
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
  const [branchScope, setBranchScope] = useState<MetricsBranchScope>('default')
  const [excludeMerges, setExcludeMerges] = useState<boolean>(false)

  const [metrics, setMetrics] = useState<RepositoryMetricsResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [syncingAll, setSyncingAll] = useState<boolean>(false)

  const loadMetrics = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      try {
        const res = await api.getRepositoryMetrics({
          days,
          branchScope,
          timezone: browserTimezone,
          excludeMerges,
        })
        setMetrics(res)
      } catch (err) {
        if (!silent) {
          toastError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar métricas gerais dos repositórios.',
          )
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [days, branchScope, browserTimezone, excludeMerges],
  )

  useEffect(() => {
    void loadMetrics(false)
  }, [loadMetrics])

  const handleSyncAll = async () => {
    setSyncingAll(true)
    try {
      const res = await api.syncAllRepositories()
      toastSuccess(
        `${res.queuedCount} repositório(s) enfileirado(s) para sincronização.`,
      )
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao sincronizar repositórios.')
    } finally {
      setSyncingAll(false)
    }
  }

  const openSingleRepoMetrics = (repositoryId: string) => {
    navigate(`/repositories/${repositoryId}/metrics`, {
      state: {
        fromPath: '/repositories/metrics',
        fromLabel: 'Métricas Gerais',
      },
    })
  }

  const availableRepos = metrics?.scope.repositories ?? []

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
            <Layers className="size-6 text-sky-600 dark:text-sky-400" />
            <h1 className="text-2xl font-semibold tracking-tight">
              Métricas Gerais dos Repositórios
            </h1>
            {metrics && (
              <Badge variant="secondary" className="text-xs">
                {metrics.scope.analyzedRepositoriesCount} projeto(s) clonado(s) analisado(s)
              </Badge>
            )}
          </div>

          <p className="text-sm text-muted-foreground">
            Visão consolidada somando todos os repositórios baixados localmente. Para analisar um projeto isoladamente, selecione-o abaixo ou clique na tabela comparativa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableRepos.length > 0 && (
            <Select
              value=""
              onValueChange={(repoId) => {
                if (!repoId) return
                openSingleRepoMetrics(repoId)
              }}
            >
              <SelectTrigger className="w-64">
                <FolderGit2 className="mr-1.5 size-4 shrink-0 text-orange-600 dark:text-orange-400" />
                <SelectValue placeholder="Abrir métricas de um projeto...">
                  Abrir métricas de um projeto...
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {availableRepos.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {canEdit && availableRepos.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSyncAll}
              disabled={syncingAll}
            >
              {syncingAll ? (
                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 size-3.5" />
              )}
              Sincronizar Todos
            </Button>
          )}
        </div>
      </div>

      <RepositoryMetricsDashboard
        mode="global"
        metrics={metrics}
        loading={loading}
        refreshing={refreshing}
        days={days}
        onDaysChange={setDays}
        branchScope={branchScope}
        onBranchScopeChange={setBranchScope}
        excludeMerges={excludeMerges}
        onExcludeMergesChange={setExcludeMerges}
        onRefresh={() => void loadMetrics(true)}
        onSelectRepository={openSingleRepoMetrics}
      />
    </div>
  )
}
