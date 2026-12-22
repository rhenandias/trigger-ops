import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  GitBranch,
  HardDrive,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  Unlock,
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
  type CodeRepositoryItem,
  type MetricsBranchScope,
  type RepositoryMetricsResponse,
} from '@/lib/api'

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

export function RepositoryMetricsPage() {
  const { id } = useParams<{ id: string }>()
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

  const [repos, setRepos] = useState<CodeRepositoryItem[]>([])
  const [metrics, setMetrics] = useState<RepositoryMetricsResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [syncingRepo, setSyncingRepo] = useState<boolean>(false)

  const currentRepo = useMemo(
    () => repos.find((r) => r.id === id) || null,
    [repos, id],
  )

  const readyRepos = useMemo(
    () => repos.filter((r) => r.status === 'READY' || r.status === 'SYNCING' || r.id === id),
    [repos, id],
  )

  const prevStatusRef = useRef<string | null>(null)

  const loadRepos = useCallback(async () => {
    try {
      const res = await api.listRepositories({ perPage: 500 })
      setRepos(res.items)
    } catch {
      // silencioso no refresh secundário
    }
  }, [])

  const loadMetrics = useCallback(
    async (silent = false) => {
      if (!id) return
      if (silent) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      try {
        const [reposRes, metricsRes] = await Promise.all([
          api.listRepositories({ perPage: 500 }),
          api.getRepositoryMetrics({
            repositoryId: id,
            days,
            branchScope,
            timezone: browserTimezone,
            excludeMerges,
          }),
        ])
        setRepos(reposRes.items)
        setMetrics(metricsRes)
      } catch (err) {
        if (!silent) {
          toastError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar métricas deste repositório.',
          )
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [id, days, branchScope, browserTimezone, excludeMerges],
  )

  useEffect(() => {
    void loadMetrics(false)
  }, [loadMetrics])

  const activeMetrics =
    metrics && metrics.scope.repositoryId === id ? metrics : null

  const isBusy = Boolean(
    currentRepo &&
      ['PENDING', 'CLONING', 'SYNCING', 'DELETING'].includes(currentRepo.status),
  )

  useEffect(() => {
    if (!isBusy) {
      if (
        prevStatusRef.current &&
        ['CLONING', 'SYNCING'].includes(prevStatusRef.current) &&
        currentRepo?.status === 'READY'
      ) {
        void loadMetrics(true)
      }
      prevStatusRef.current = currentRepo?.status ?? null
      return
    }

    prevStatusRef.current = currentRepo?.status ?? null
    const timer = setInterval(() => {
      void loadRepos()
    }, 2500)
    return () => clearInterval(timer)
  }, [isBusy, currentRepo?.status, loadRepos, loadMetrics])

  const handleSyncNow = async () => {
    if (!id) return
    setSyncingRepo(true)
    try {
      await api.syncRepository(id)
      toastSuccess('Sincronização do repositório iniciada em segundo plano.')
      await loadRepos()
    } catch (err) {
      toastError(err instanceof Error ? err.message : 'Erro ao sincronizar repositório.')
    } finally {
      setSyncingRepo(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho dedicado do Projeto */}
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
            <BarChart3 className="size-6 text-orange-600 dark:text-orange-400" />
            <h1 className="text-2xl font-semibold tracking-tight">
              {currentRepo ? currentRepo.fullName : 'Métricas do Repositório'}
            </h1>
            {currentRepo && (
              <>
                <Badge variant="outline" className="gap-1 text-xs">
                  {currentRepo.isPrivate ? (
                    <>
                      <Lock className="size-3" /> Privado
                    </>
                  ) : (
                    <>
                      <Unlock className="size-3" /> Público
                    </>
                  )}
                </Badge>
                {currentRepo.language && (
                  <Badge variant="secondary" className="text-xs">
                    {currentRepo.language}
                  </Badge>
                )}
                {currentRepo.status === 'READY' ? (
                  <Badge
                    variant="secondary"
                    className="gap-1 text-xs text-emerald-700 dark:text-emerald-400"
                  >
                    <CheckCircle2 className="size-3" /> Pronto
                  </Badge>
                ) : isBusy ? (
                  <Badge
                    variant="secondary"
                    className="gap-1 text-xs text-indigo-700 dark:text-indigo-400"
                  >
                    <Loader2 className="size-3 animate-spin" /> Sincronizando...
                  </Badge>
                ) : null}
              </>
            )}
          </div>

          {currentRepo && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1 font-mono">
                <GitBranch className="size-3.5" />
                Branch padrão: <strong className="text-foreground">{currentRepo.defaultBranch}</strong>
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                <HardDrive className="size-3.5" />
                {formatBytes(currentRepo.diskSizeBytes)}
              </span>
              <span>Último sync: {formatDateTime(currentRepo.lastSyncedAt)}</span>
              {currentRepo.webUrl && (
                <a
                  href={currentRepo.webUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  Abrir no provedor
                  <ExternalLink className="size-3" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Troca rápida de projeto + link para Métricas Gerais + Sync */}
        <div className="flex flex-wrap items-center gap-2">
          {readyRepos.length > 1 && (
            <Select
              value={id || ''}
              onValueChange={(nextId) => {
                if (!nextId || nextId === id) return
                navigate(`/repositories/${nextId}/metrics`, { state: location.state })
              }}
            >
              <SelectTrigger className="w-64">
                <FolderGit2 className="mr-1.5 size-4 shrink-0 text-orange-600 dark:text-orange-400" />
                <SelectValue placeholder="Trocar repositório">
                  {currentRepo?.fullName || 'Selecionar repositório'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {readyRepos.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {canEdit && currentRepo && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSyncNow}
              disabled={syncingRepo || isBusy}
            >
              <RefreshCw
                className={`mr-1.5 size-3.5 ${syncingRepo || isBusy ? 'animate-spin' : ''}`}
              />
              Sincronizar Git
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link to="/repositories/metrics" state={location.state} />}
          >
            <Layers className="mr-1.5 size-3.5 text-sky-600 dark:text-sky-400" />
            Ver Métricas Gerais
          </Button>
        </div>
      </div>

      <RepositoryMetricsDashboard
        mode="single"
        metrics={activeMetrics}
        loading={loading || (Boolean(metrics) && metrics?.scope.repositoryId !== id)}
        refreshing={refreshing}
        days={days}
        onDaysChange={setDays}
        branchScope={branchScope}
        onBranchScopeChange={setBranchScope}
        excludeMerges={excludeMerges}
        onExcludeMergesChange={setExcludeMerges}
        onRefresh={() => void loadMetrics(true)}
        defaultBranchLabel={currentRepo?.defaultBranch || 'main'}
      />
    </div>
  )
}
