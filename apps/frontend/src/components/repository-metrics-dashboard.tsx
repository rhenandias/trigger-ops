import { useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CalendarRange,
  Clock,
  ExternalLink,
  FileCode2,
  Flame,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from 'recharts'
import { LoadingState } from '@/components/loading-state'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { TablePaginationBar } from '@/components/table-pagination-bar'
import {
  paginateClientList,
  usePersistedListFilters,
  usePersistedTablePagination,
} from '@/contexts/list-state-context'
import type {
  MetricsBranchScope,
  MetricsTimelineGranularity,
  RepositoryCalendarDay,
  RepositoryMetricsResponse,
} from '@/lib/api'

const METRICS_PERIOD_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 7, label: 'Últimos 7 dias' },
  { value: 30, label: 'Últimos 30 dias' },
  { value: 90, label: 'Últimos 90 dias' },
  { value: 180, label: 'Últimos 6 meses' },
  { value: 365, label: 'Último ano (365d)' },
  { value: 0, label: 'Todo o histórico' },
]

const timelineCommitsChartConfig = {
  regularCommits: {
    label: 'Commits diretos/branch',
    theme: { light: '#0284c7', dark: '#38bdf8' },
  },
  mergeCommits: {
    label: 'Merges (PRs)',
    theme: { light: '#7c3aed', dark: '#a78bfa' },
  },
} satisfies ChartConfig

const timelineChurnChartConfig = {
  insertions: {
    label: 'Linhas inseridas (+)',
    theme: { light: '#059669', dark: '#34d399' },
  },
  deletions: {
    label: 'Linhas removidas (-)',
    theme: { light: '#e11d48', dark: '#fb7185' },
  },
} satisfies ChartConfig

const hourlyChartConfig = {
  commits: {
    label: 'Commits no horário',
    theme: { light: '#0284c7', dark: '#38bdf8' },
  },
} satisfies ChartConfig

const weekdayChartConfig = {
  commits: {
    label: 'Commits no dia',
    theme: { light: '#4f46e5', dark: '#818cf8' },
  },
} satisfies ChartConfig

function formatCompactNumber(num: number): string {
  const abs = Math.abs(num)
  if (abs >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1)}M`
  }
  if (abs >= 10_000) {
    return `${(num / 1_000).toFixed(1)}k`
  }
  return num.toLocaleString('pt-BR')
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function formatRelativeAge(ageDays: number): string {
  if (ageDays <= 0) return 'Hoje'
  if (ageDays === 1) return 'Há 1 dia'
  if (ageDays < 30) return `Há ${ageDays} dias`
  const months = Math.floor(ageDays / 30)
  if (months < 12) return `Há ${months} ${months === 1 ? 'mês' : 'meses'} (${ageDays}d)`
  const years = (ageDays / 365).toFixed(1)
  return `Há ${years} ano(s) (${ageDays}d)`
}

function getInitials(name: string, email: string): string {
  const clean = (name || email || '?').trim()
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  return clean.slice(0, 2).toUpperCase()
}

function getGranularityLabel(g: MetricsTimelineGranularity): string {
  switch (g) {
    case 'day':
      return 'Agrupado por dia'
    case 'week':
      return 'Agrupado por semana'
    case 'month':
      return 'Agrupado por mês'
  }
}

function getPunchcardLevelClass(commits: number, maxCommits: number): string {
  if (commits <= 0 || maxCommits <= 0) {
    return 'bg-muted/50 border-border/40 text-transparent'
  }
  const ratio = commits / maxCommits
  if (ratio <= 0.25) {
    return 'bg-sky-500/20 border-sky-500/30 text-sky-900 dark:text-sky-200'
  }
  if (ratio <= 0.5) {
    return 'bg-sky-500/45 border-sky-500/50 text-sky-950 dark:text-sky-100'
  }
  if (ratio <= 0.75) {
    return 'bg-sky-600/75 border-sky-500 text-white'
  }
  return 'bg-sky-600 border-sky-400 text-white font-semibold shadow-xs'
}

const CALENDAR_WEEKDAYS_PT = [
  { short: 'Dom', full: 'Domingo', isWeekend: true },
  { short: 'Seg', full: 'Segunda-feira', isWeekend: false },
  { short: 'Ter', full: 'Terça-feira', isWeekend: false },
  { short: 'Qua', full: 'Quarta-feira', isWeekend: false },
  { short: 'Qui', full: 'Quinta-feira', isWeekend: false },
  { short: 'Sex', full: 'Sexta-feira', isWeekend: false },
  { short: 'Sáb', full: 'Sábado', isWeekend: true },
]

const CALENDAR_MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
]

function formatCalendarDayPt(dateKey: string, weekday: number): string {
  const [y, m, d] = dateKey.split('-')
  const dayName = CALENDAR_WEEKDAYS_PT[weekday]?.full ?? ''
  return `${dayName}, ${d}/${m}/${y}`
}

function getContributionTileClass(commits: number, maxCommits: number): string {
  if (commits <= 0 || maxCommits <= 0) {
    return 'bg-muted/70 border-border/50'
  }
  const ratio = commits / maxCommits
  if (ratio <= 0.25) {
    return 'bg-emerald-200 border-emerald-300/80 dark:bg-emerald-950 dark:border-emerald-800/80'
  }
  if (ratio <= 0.5) {
    return 'bg-emerald-400/85 border-emerald-500/60 dark:bg-emerald-800 dark:border-emerald-700'
  }
  if (ratio <= 0.75) {
    return 'bg-emerald-500 border-emerald-600/80 dark:bg-emerald-600 dark:border-emerald-500'
  }
  return 'bg-emerald-700 border-emerald-800 dark:bg-emerald-400 dark:border-emerald-300'
}

export interface RepositoryMetricsDashboardProps {
  mode: 'single' | 'global'
  metrics: RepositoryMetricsResponse | null
  loading: boolean
  refreshing?: boolean
  days: number
  onDaysChange: (days: number) => void
  branchScope: MetricsBranchScope
  onBranchScopeChange: (scope: MetricsBranchScope) => void
  excludeMerges: boolean
  onExcludeMergesChange: (exclude: boolean) => void
  onRefresh: () => void
  defaultBranchLabel?: string
  onSelectRepository?: (repositoryId: string) => void
}

export function RepositoryMetricsDashboard({
  mode,
  metrics,
  loading,
  refreshing = false,
  days,
  onDaysChange,
  branchScope,
  onBranchScopeChange,
  excludeMerges,
  onExcludeMergesChange,
  onRefresh,
  defaultBranchLabel,
  onSelectRepository,
}: RepositoryMetricsDashboardProps) {
  const scopeKey =
    mode === 'global' ? 'global' : metrics?.scope.repositoryId || 'single'

  const [timelineMode, setTimelineMode] = useState<'commits' | 'churn'>('commits')
  const [detailTab, setDetailTab] = useState<string>(
    mode === 'global' ? 'projects' : 'branches',
  )
  const {
    search: projectSearch,
    setSearch: setProjectSearch,
    page: projectsPage,
    setPage: setProjectsPage,
    perPage: projectsPerPage,
    setPerPage: setProjectsPerPage,
  } = usePersistedListFilters(`metrics_projects_${scopeKey}`)

  const {
    search: branchSearch,
    setSearch: setBranchSearch,
    filterValues: branchFilterState,
    setFilterValues: setBranchFilterState,
    page: branchesPage,
    setPage: setBranchesPage,
    perPage: branchesPerPage,
    setPerPage: setBranchesPerPage,
  } = usePersistedListFilters(`metrics_branches_${scopeKey}`)
  const branchFilter =
    (branchFilterState.state as 'all' | 'unmerged' | 'merged' | 'stale') || 'all'
  const setBranchFilter = (next: 'all' | 'unmerged' | 'merged' | 'stale') =>
    setBranchFilterState(next === 'all' ? {} : { state: next })

  const {
    search: authorSearch,
    setSearch: setAuthorSearch,
    page: authorsPage,
    setPage: setAuthorsPage,
    perPage: authorsPerPage,
    setPerPage: setAuthorsPerPage,
  } = usePersistedListFilters(`metrics_authors_${scopeKey}`)

  const commitsPag = usePersistedTablePagination(`metrics_commits_${scopeKey}`)
  const hotfilesPag = usePersistedTablePagination(`metrics_hotfiles_${scopeKey}`)

  const selectedPeriodLabel =
    METRICS_PERIOD_OPTIONS.find((opt) => opt.value === days)?.label ?? 'Últimos 90 dias'

  const branchScopeLabel =
    branchScope === 'default'
      ? mode === 'single' && defaultBranchLabel
        ? `Branch principal (${defaultBranchLabel})`
        : 'Branch principal (main/padrão)'
      : 'Todas as branches remotas'

  const punchcardGrid = useMemo(() => {
    const matrix: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 0),
    )
    if (!metrics) return matrix
    for (const cell of metrics.punchcard.cells) {
      if (cell.day >= 0 && cell.day < 7 && cell.hour >= 0 && cell.hour < 24) {
        matrix[cell.day][cell.hour] = cell.commits
      }
    }
    return matrix
  }, [metrics])

  const activityWeeks = useMemo(() => {
    const cal = metrics?.activityCalendar
    if (!cal || cal.days.length === 0) {
      return [] as Array<{
        key: string
        monthLabel: string | null
        slots: Array<RepositoryCalendarDay | null>
      }>
    }

    const rawWeeks: Array<Array<RepositoryCalendarDay | null>> = []
    let currentSlots: Array<RepositoryCalendarDay | null> = Array.from(
      { length: 7 },
      () => null,
    )

    for (const day of cal.days) {
      if (day.weekday === 0 && currentSlots.some(Boolean)) {
        rawWeeks.push(currentSlots)
        currentSlots = Array.from({ length: 7 }, () => null)
      }
      currentSlots[day.weekday] = day
    }
    if (currentSlots.some(Boolean)) {
      rawWeeks.push(currentSlots)
    }

    let lastSeenYearMonth = ''
    let lastLabeledCol = -10

    return rawWeeks.map((slots, colIdx) => {
      const firstOfMonthSlot = slots.find((s) => s?.date.endsWith('-01'))
      const representative = firstOfMonthSlot ?? slots.find(Boolean)!
      const ym = representative.date.slice(0, 7)
      const monthIdx = Math.max(
        0,
        Math.min(11, (parseInt(representative.date.slice(5, 7), 10) || 1) - 1),
      )

      let monthLabel: string | null = null
      if (ym !== lastSeenYearMonth) {
        lastSeenYearMonth = ym
        if (colIdx === 0 || colIdx - lastLabeledCol >= 3) {
          monthLabel = CALENDAR_MONTHS_PT[monthIdx]
          lastLabeledCol = colIdx
        }
      }

      return {
        key: representative.date,
        monthLabel,
        slots,
      }
    })
  }, [metrics])

  const filteredBranches = useMemo(() => {
    if (!metrics) return []
    const q = branchSearch.trim().toLowerCase()
    return metrics.openBranches.filter((b) => {
      if (branchFilter === 'unmerged' && b.isMerged) return false
      if (branchFilter === 'merged' && !b.isMerged) return false
      if (branchFilter === 'stale' && !b.isStale) return false
      if (!q) return true
      return (
        b.name.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.authorEmail.toLowerCase().includes(q) ||
        b.subject.toLowerCase().includes(q) ||
        b.repositoryName.toLowerCase().includes(q)
      )
    })
  }, [metrics, branchFilter, branchSearch])

  const filteredAuthors = useMemo(() => {
    if (!metrics) return []
    const q = authorSearch.trim().toLowerCase()
    if (!q) return metrics.authors
    return metrics.authors.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q),
    )
  }, [metrics, authorSearch])

  const filteredProjects = useMemo(() => {
    if (!metrics) return []
    const q = projectSearch.trim().toLowerCase()
    if (!q) return metrics.repositoryBreakdown
    return metrics.repositoryBreakdown.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        (p.language || '').toLowerCase().includes(q) ||
        p.defaultBranch.toLowerCase().includes(q),
    )
  }, [metrics, projectSearch])

  const pagedProjects = useMemo(
    () => paginateClientList(filteredProjects, projectsPage, projectsPerPage),
    [filteredProjects, projectsPage, projectsPerPage],
  )
  const pagedBranches = useMemo(
    () => paginateClientList(filteredBranches, branchesPage, branchesPerPage),
    [filteredBranches, branchesPage, branchesPerPage],
  )
  const pagedAuthors = useMemo(
    () => paginateClientList(filteredAuthors, authorsPage, authorsPerPage),
    [filteredAuthors, authorsPage, authorsPerPage],
  )
  const pagedCommits = useMemo(
    () =>
      paginateClientList(
        metrics?.recentCommits ?? [],
        commitsPag.page,
        commitsPag.perPage,
      ),
    [metrics?.recentCommits, commitsPag.page, commitsPag.perPage],
  )
  const pagedHotFiles = useMemo(
    () =>
      paginateClientList(
        metrics?.hotFiles ?? [],
        hotfilesPag.page,
        hotfilesPag.perPage,
      ),
    [metrics?.hotFiles, hotfilesPag.page, hotfilesPag.perPage],
  )

  const totalChurn = (metrics?.summary.insertions ?? 0) + (metrics?.summary.deletions ?? 0)
  const insertionRatioPct =
    totalChurn > 0
      ? Math.round(((metrics?.summary.insertions ?? 0) / totalChurn) * 100)
      : 50

  return (
    <div className="space-y-6">
      {/* Barra de Filtros Analíticos */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="size-4 text-muted-foreground" />
              <Select
                value={String(days)}
                onValueChange={(val) => {
                  if (val === null) return
                  onDaysChange(Number(val))
                }}
              >
                <SelectTrigger className="w-48">
                  <SelectValue>{selectedPeriodLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {METRICS_PERIOD_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={String(opt.value)}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <GitBranch className="size-4 text-muted-foreground" />
              <Select
                value={branchScope}
                onValueChange={(val) => {
                  if (!val) return
                  onBranchScopeChange(val as MetricsBranchScope)
                }}
              >
                <SelectTrigger className="w-60">
                  <SelectValue>{branchScopeLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">
                    {mode === 'single' && defaultBranchLabel
                      ? `Branch principal (${defaultBranchLabel})`
                      : 'Branch principal (main/padrão)'}
                  </SelectItem>
                  <SelectItem value="all">Todas as branches remotas</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs select-none">
              <Switch
                size="sm"
                checked={excludeMerges}
                onCheckedChange={(checked) => onExcludeMergesChange(Boolean(checked))}
              />
              <span>Ocultar commits de merge</span>
              {excludeMerges && (metrics?.summary.observedMergeCommits ?? 0) > 0 && (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                  -{metrics?.summary.observedMergeCommits}
                </Badge>
              )}
            </label>
          </div>

          <div className="flex items-center gap-2">
            {metrics && (
              <span className="text-xs text-muted-foreground">
                Fuso: <span className="font-mono">{metrics.scope.timezone}</span>
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={loading || refreshing}
            >
              <RefreshCw
                className={`mr-1.5 size-3.5 ${loading || refreshing ? 'animate-spin' : ''}`}
              />
              Atualizar leitura
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading && !metrics ? (
        <LoadingState />
      ) : !metrics || metrics.scope.analyzedRepositoriesCount === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {mode === 'single'
              ? 'Este repositório ainda não está pronto em disco. Aguarde a conclusão do clone ou sincronize-o primeiro.'
              : 'Nenhum repositório pronto em disco para extrair métricas. Adicione e clone repositórios na tela principal.'}
          </CardContent>
        </Card>
      ) : (
        <>
          {metrics.scope.truncatedHistory && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                O período selecionado excede 20.000 commits em um único repositório; os indicadores consideram os 20.000 commits mais recentes por repositório.
              </span>
            </div>
          )}

          {/* KPIs Principais */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">
                  {branchScope === 'default' ? 'Commits na Branch Principal' : 'Commits Analisados'}
                </CardTitle>
                <GitCommitHorizontal className="size-4 text-sky-600 dark:text-sky-400" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tabular-nums">
                  {metrics.summary.totalCommits.toLocaleString('pt-BR')}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {excludeMerges
                    ? `${metrics.summary.regularCommits.toLocaleString('pt-BR')} diretos (${metrics.summary.observedMergeCommits} merges ocultos)`
                    : `${metrics.summary.regularCommits.toLocaleString('pt-BR')} regulares · ${metrics.summary.mergeCommits.toLocaleString('pt-BR')} merges`}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Média de <strong>{metrics.summary.avgCommitsPerActiveDay}</strong>/dia em{' '}
                  {metrics.summary.activeDays} dia(s) ativo(s)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Inserções &amp; Remoções</CardTitle>
                <Activity className="size-4 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-baseline gap-2 text-xl font-semibold tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    +{formatCompactNumber(metrics.summary.insertions)}
                  </span>
                  <span className="text-sm font-normal text-muted-foreground">/</span>
                  <span className="text-rose-600 dark:text-rose-400">
                    -{formatCompactNumber(metrics.summary.deletions)}
                  </span>
                </div>
                <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="bg-emerald-500 transition-all"
                    style={{ width: `${insertionRatioPct}%` }}
                  />
                  <div
                    className="bg-rose-500 transition-all"
                    style={{ width: `${100 - insertionRatioPct}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Saldo:{' '}
                  <strong className="font-mono">
                    {metrics.summary.netLines >= 0 ? '+' : ''}
                    {metrics.summary.netLines.toLocaleString('pt-BR')}
                  </strong>{' '}
                  linhas · {metrics.summary.filesChanged.toLocaleString('pt-BR')} arquivo(s)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Usuários / Autores</CardTitle>
                <Users className="size-4 text-violet-600 dark:text-violet-400" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tabular-nums">
                  {metrics.summary.activeAuthors.toLocaleString('pt-BR')}
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {metrics.authors[0]
                    ? `Top: ${metrics.authors[0].name} (${metrics.authors[0].sharePct}%)`
                    : 'Nenhum commit no período'}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {metrics.summary.businessHoursCommitsPct}% comercial ·{' '}
                  {metrics.summary.weekendCommitsPct}% fim de semana
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Branches em Aberto</CardTitle>
                <GitBranch className="size-4 text-orange-600 dark:text-orange-400" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tabular-nums">
                  {metrics.summary.openBranchesCount.toLocaleString('pt-BR')}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  <strong>{metrics.summary.unmergedBranchesCount}</strong> pendente(s) de merge ·{' '}
                  {metrics.summary.mergedBranchesCount} já mesclada(s)
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {metrics.summary.activeBranchesCount} ativa(s) (&le;30d) ·{' '}
                  <span
                    className={
                      metrics.summary.staleBranchesCount > 0
                        ? 'font-medium text-amber-600 dark:text-amber-400'
                        : ''
                    }
                  >
                    {metrics.summary.staleBranchesCount} obsoleta(s) (&gt;30d)
                  </span>
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Faixa Compacta: Carga de Code Review (Média por Pull Request) */}
          {metrics.codeReview && (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
                <div className="space-y-0.5">
                  <CardTitle className="flex items-center gap-2 text-sm font-medium">
                    <GitPullRequest className="size-4 text-violet-600 dark:text-violet-400" />
                    Carga de Code Review — Média por Pull Request
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Esforço humano estimado por PR de código (desconta lockfiles, snapshots gerados automaticamente e merges de promoção entre ambientes)
                  </CardDescription>
                </div>
                {metrics.codeReview.totalPullRequests > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary" className="text-xs">
                      {metrics.codeReview.totalPullRequests.toLocaleString('pt-BR')} PR(s) analisado(s)
                    </Badge>
                    {metrics.codeReview.promotionMergesSkipped > 0 && (
                      <Badge variant="outline" className="text-[11px] text-muted-foreground">
                        {metrics.codeReview.promotionMergesSkipped} merge(s) de release ignorado(s)
                      </Badge>
                    )}
                  </div>
                )}
              </CardHeader>
              <CardContent>
                {metrics.codeReview.totalPullRequests === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nenhum Pull Request identificado no período selecionado (apenas commits diretos na branch).
                  </p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Média Revisável / PR</p>
                      <div className="flex flex-wrap items-baseline gap-1.5 text-lg font-semibold tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{metrics.codeReview.avgReviewInsertions.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-xs font-normal text-muted-foreground">/</span>
                        <span className="text-rose-600 dark:text-rose-400">
                          -{metrics.codeReview.avgReviewDeletions.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-xs font-normal text-muted-foreground">
                          ({metrics.codeReview.avgReviewLines.toLocaleString('pt-BR')} linhas)
                        </span>
                      </div>
                      {metrics.codeReview.generatedNoisePct > 0 ? (
                        <p className="text-[11px] text-muted-foreground">
                          Bruto c/ gerados: +{formatCompactNumber(metrics.codeReview.avgRawInsertions)} / -
                          {formatCompactNumber(metrics.codeReview.avgRawDeletions)} ({metrics.codeReview.generatedNoisePct}% ruído)
                        </p>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Sem ruído relevante de lockfiles/snapshots
                        </p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Tamanho Típico (Mediana)</p>
                      <div className="text-lg font-semibold tabular-nums">
                        {metrics.codeReview.medianReviewLines.toLocaleString('pt-BR')}{' '}
                        <span className="text-xs font-normal text-muted-foreground">linhas/PR</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Média de <strong>{metrics.codeReview.avgReviewFiles}</strong> arquivo(s)/PR · P90:{' '}
                        {metrics.codeReview.p90ReviewLines.toLocaleString('pt-BR')} linhas
                      </p>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs text-muted-foreground">Ritmo de Demanda de Review</p>
                      <div className="text-lg font-semibold tabular-nums">
                        {metrics.codeReview.prsPerActiveReviewDay}{' '}
                        <span className="text-xs font-normal text-muted-foreground">
                          PR(s)/dia de review
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {metrics.codeReview.topReviewers.length > 0
                          ? `Integradores: ${metrics.codeReview.topReviewers
                              .slice(0, 2)
                              .map((r) => `${r.name} (${r.mergedCount})`)
                              .join(', ')}`
                          : `Em ${metrics.codeReview.activeReviewDays} dia(s) com entregas`}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs text-muted-foreground">Distribuição de Complexidade</p>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                        {[
                          {
                            count: metrics.codeReview.sizeDistribution.smallCount,
                            cls: 'bg-emerald-500',
                            label: '≤200 linhas',
                          },
                          {
                            count: metrics.codeReview.sizeDistribution.mediumCount,
                            cls: 'bg-sky-500',
                            label: '201–500 linhas',
                          },
                          {
                            count: metrics.codeReview.sizeDistribution.largeCount,
                            cls: 'bg-amber-500',
                            label: '501–1k linhas',
                          },
                          {
                            count: metrics.codeReview.sizeDistribution.xlargeCount,
                            cls: 'bg-rose-500',
                            label: '>1k linhas',
                          },
                        ].map((seg) => {
                          const pct =
                            metrics.codeReview && metrics.codeReview.totalPullRequests > 0
                              ? (seg.count / metrics.codeReview.totalPullRequests) * 100
                              : 0
                          return pct > 0 ? (
                            <div
                              key={seg.label}
                              className={seg.cls}
                              style={{ width: `${pct}%` }}
                              title={`${seg.label}: ${seg.count} PR(s) (${pct.toFixed(1)}%)`}
                            />
                          ) : null
                        })}
                      </div>
                      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[10px] text-muted-foreground">
                        <span>
                          <span className="inline-block size-1.5 rounded-full bg-emerald-500 align-middle" />{' '}
                          ≤200: {metrics.codeReview.sizeDistribution.smallCount}
                        </span>
                        <span>
                          <span className="inline-block size-1.5 rounded-full bg-sky-500 align-middle" />{' '}
                          201-500: {metrics.codeReview.sizeDistribution.mediumCount}
                        </span>
                        <span>
                          <span className="inline-block size-1.5 rounded-full bg-amber-500 align-middle" />{' '}
                          501-1k: {metrics.codeReview.sizeDistribution.largeCount}
                        </span>
                        <span>
                          <span className="inline-block size-1.5 rounded-full bg-rose-500 align-middle" />{' '}
                          &gt;1k: {metrics.codeReview.sizeDistribution.xlargeCount}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Série Temporal: Evolução de Commits e Churn */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  {timelineMode === 'commits'
                    ? 'Evolução de Commits no Tempo'
                    : 'Volume de Inserções e Remoções no Tempo'}
                </CardTitle>
                <CardDescription>
                  {getGranularityLabel(metrics.timeline.granularity)} ·{' '}
                  {branchScope === 'default'
                    ? 'Histórico consolidado na branch principal'
                    : 'Histórico considerando todas as branches remotas'}
                </CardDescription>
              </div>
              <div className="inline-flex rounded-lg border bg-muted/50 p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={timelineMode === 'commits' ? 'secondary' : 'ghost'}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setTimelineMode('commits')}
                >
                  Commits
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={timelineMode === 'churn' ? 'secondary' : 'ghost'}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setTimelineMode('churn')}
                >
                  Inserções / Remoções
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {metrics.timeline.points.length === 0 || metrics.summary.totalCommits === 0 ? (
                <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
                  Nenhum commit registrado na janela de tempo selecionada.
                </div>
              ) : timelineMode === 'commits' ? (
                <ChartContainer
                  config={timelineCommitsChartConfig}
                  className="aspect-auto h-64 w-full"
                >
                  <BarChart data={metrics.timeline.points} margin={{ left: 4, right: 8, top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      width={36}
                    />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          labelFormatter={(_, payload) => {
                            const rawDate = payload?.[0]?.payload?.date
                            return rawDate ? `Período: ${rawDate}` : 'Período'
                          }}
                        />
                      }
                    />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="regularCommits"
                      stackId="commits"
                      fill="var(--color-regularCommits)"
                      radius={excludeMerges ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    />
                    {!excludeMerges && (
                      <Bar
                        dataKey="mergeCommits"
                        stackId="commits"
                        fill="var(--color-mergeCommits)"
                        radius={[4, 4, 0, 0]}
                      />
                    )}
                  </BarChart>
                </ChartContainer>
              ) : (
                <ChartContainer
                  config={timelineChurnChartConfig}
                  className="aspect-auto h-64 w-full"
                >
                  <BarChart data={metrics.timeline.points} margin={{ left: 4, right: 8, top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      tickFormatter={(v) => formatCompactNumber(Number(v))}
                    />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          labelFormatter={(_, payload) => {
                            const rawDate = payload?.[0]?.payload?.date
                            return rawDate ? `Período: ${rawDate}` : 'Período'
                          }}
                        />
                      }
                    />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="insertions"
                      fill="var(--color-insertions)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="deletions"
                      fill="var(--color-deletions)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          {/* Horários do Dia & Dias da Semana */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Clock className="size-4 text-sky-600 dark:text-sky-400" />
                    Volume de Commits por Horário
                  </CardTitle>
                  <CardDescription>
                    Distribuição nas 24 horas do dia segundo o horário do autor
                  </CardDescription>
                </div>
                {metrics.summary.peakHour && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    Pico: {metrics.summary.peakHour.label} ({metrics.summary.peakHour.commits})
                  </Badge>
                )}
              </CardHeader>
              <CardContent>
                <ChartContainer config={hourlyChartConfig} className="aspect-auto h-56 w-full">
                  <BarChart data={metrics.byHour} margin={{ left: 0, right: 4, top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      interval={2}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      width={32}
                    />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          labelFormatter={(label, payload) => {
                            const item = payload?.[0]?.payload
                            if (!item) return String(label)
                            return `Faixa ${item.label} (+${item.insertions.toLocaleString('pt-BR')} / -${item.deletions.toLocaleString('pt-BR')} linhas)`
                          }}
                        />
                      }
                    />
                    <Bar
                      dataKey="commits"
                      fill="var(--color-commits)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarDays className="size-4 text-indigo-600 dark:text-indigo-400" />
                    Commits por Dia da Semana
                  </CardTitle>
                  <CardDescription>
                    Comparativo entre dias úteis e finais de semana
                  </CardDescription>
                </div>
                {metrics.summary.peakWeekday && (
                  <Badge variant="secondary" className="text-xs">
                    Mais ativo: {metrics.summary.peakWeekday.label} ({metrics.summary.peakWeekday.commits})
                  </Badge>
                )}
              </CardHeader>
              <CardContent>
                <ChartContainer config={weekdayChartConfig} className="aspect-auto h-56 w-full">
                  <BarChart data={metrics.byWeekday} margin={{ left: 0, right: 4, top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="shortLabel" tickLine={false} axisLine={false} />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      width={32}
                    />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          labelFormatter={(_, payload) => {
                            const item = payload?.[0]?.payload
                            if (!item) return ''
                            return `${item.fullLabel} (+${item.insertions.toLocaleString('pt-BR')} / -${item.deletions.toLocaleString('pt-BR')} linhas)`
                          }}
                        />
                      }
                    />
                    <Bar dataKey="commits" radius={[4, 4, 0, 0]}>
                      {metrics.byWeekday.map((entry) => (
                        <Cell
                          key={entry.day}
                          fill={entry.isWeekend ? '#f59e0b' : 'var(--color-commits)'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartContainer>
              </CardContent>
            </Card>
          </div>

          {/* Mapa de Calor (Punchcard 7 dias x 24 horas) */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base">
                  Mapa de Calor — Dia da Semana × Horário
                </CardTitle>
                <CardDescription>
                  Concentração de commits por dia e hora ({metrics.scope.timezone}). Passe o cursor sobre um bloco para ver o volume exato.
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>Menor</span>
                <span className="size-3 rounded-[3px] border border-border/40 bg-muted/50" />
                <span className="size-3 rounded-[3px] border border-sky-500/30 bg-sky-500/20" />
                <span className="size-3 rounded-[3px] border border-sky-500/50 bg-sky-500/45" />
                <span className="size-3 rounded-[3px] border border-sky-500 bg-sky-600/75" />
                <span className="size-3 rounded-[3px] border border-sky-400 bg-sky-600" />
                <span>Maior</span>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="Mapa de calor de commits por dia da semana e horário">
                <div className="min-w-[640px] space-y-1.5">
                  <div className="grid grid-cols-[52px_repeat(24,minmax(0,1fr))] items-center gap-1 text-[10px] text-muted-foreground">
                    <span />
                    {Array.from({ length: 24 }, (_, h) => (
                      <span key={h} className="text-center font-mono">
                        {h % 2 === 0 ? `${String(h).padStart(2, '0')}h` : ''}
                      </span>
                    ))}
                  </div>
                  {metrics.byWeekday.map((dayMeta) => (
                    <div
                      key={dayMeta.day}
                      className="grid grid-cols-[52px_repeat(24,minmax(0,1fr))] items-center gap-1"
                    >
                      <span
                        className={`text-xs font-medium ${
                          dayMeta.isWeekend ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'
                        }`}
                      >
                        {dayMeta.shortLabel}
                      </span>
                      {Array.from({ length: 24 }, (_, hour) => {
                        const count = punchcardGrid[dayMeta.day]?.[hour] ?? 0
                        const cellClass = getPunchcardLevelClass(
                          count,
                          metrics.punchcard.maxCellCommits,
                        )
                        const hourStr = `${String(hour).padStart(2, '0')}h`
                        return (
                          <Tooltip key={hour}>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  aria-label={`${dayMeta.fullLabel} às ${hourStr}: ${count} commit(s)`}
                                  className={`flex h-6 items-center justify-center rounded-[4px] border text-[10px] tabular-nums transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring outline-none ${cellClass}`}
                                >
                                  {count > 0 ? count : ''}
                                </button>
                              }
                            />
                            <TooltipContent>
                              <span>
                                <strong>{dayMeta.fullLabel}</strong> às <strong>{hourStr}</strong>:{' '}
                                {count} {count === 1 ? 'commit' : 'commits'}
                              </span>
                            </TooltipContent>
                          </Tooltip>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Calendário de Atividade em Ladrilhos (Estilo GitHub — Dia a Dia) */}
          {metrics.activityCalendar && metrics.activityCalendar.days.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
                <div className="space-y-0.5">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarRange className="size-4 text-emerald-600 dark:text-emerald-400" />
                    Calendário de Atividade — Linha do Tempo Diária
                  </CardTitle>
                  <CardDescription>
                    Visão contínua dia a dia disposta por dia da semana (
                    {metrics.activityCalendar.cappedToYear
                      ? 'exibindo os últimos 365 dias'
                      : `${metrics.activityCalendar.totalDays} dias no período`}
                    )
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-xs">
                    {metrics.activityCalendar.activeDays} de {metrics.activityCalendar.totalDays} dias com commits
                  </Badge>
                  {metrics.activityCalendar.longestStreakDays > 1 && (
                    <Badge variant="outline" className="text-xs">
                      Maior sequência: {metrics.activityCalendar.longestStreakDays} dias seguidos
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div
                  className="overflow-x-auto pb-1"
                  tabIndex={0}
                  role="region"
                  aria-label="Calendário diário de commits em ladrilhos por dia da semana"
                >
                  {(() => {
                    const isCompact = metrics.activityCalendar.totalDays > 140
                    const tileClass = isCompact ? 'size-3.5' : 'size-4'
                    const rowHeightClass = isCompact ? 'h-3.5' : 'h-4'

                    return (
                      <div className="inline-flex items-start gap-2">
                        {/* Rótulos dos 7 dias da semana */}
                        <div className="flex shrink-0 flex-col gap-1">
                          <div className="h-4" aria-hidden="true" />
                          {CALENDAR_WEEKDAYS_PT.map((wd) => (
                            <div
                              key={wd.short}
                              className={`flex items-center pr-1 text-[10px] leading-none ${rowHeightClass} ${
                                wd.isWeekend
                                  ? 'text-amber-600/90 dark:text-amber-400/90'
                                  : 'text-muted-foreground'
                              }`}
                            >
                              {wd.short}
                            </div>
                          ))}
                        </div>

                        {/* Colunas semanais de ladrilhos */}
                        <div className="flex items-start gap-1">
                          {activityWeeks.map((week) => (
                            <div key={week.key} className="flex flex-col gap-1">
                              <div className="relative h-4">
                                {week.monthLabel && (
                                  <span className="absolute left-0 top-0 whitespace-nowrap text-[10px] font-medium leading-4 text-muted-foreground">
                                    {week.monthLabel}
                                  </span>
                                )}
                              </div>
                              {week.slots.map((slot, rowIdx) => {
                                if (!slot) {
                                  return (
                                    <span
                                      key={rowIdx}
                                      aria-hidden="true"
                                      className={`block rounded-[3px] border border-transparent bg-transparent ${tileClass}`}
                                    />
                                  )
                                }

                                const colorClass = getContributionTileClass(
                                  slot.commits,
                                  metrics.activityCalendar!.maxDailyCommits,
                                )
                                const dateLabel = formatCalendarDayPt(slot.date, slot.weekday)

                                return (
                                  <Tooltip key={slot.date}>
                                    <TooltipTrigger
                                      render={
                                        <button
                                          type="button"
                                          aria-label={`${dateLabel}: ${slot.commits} commit(s)`}
                                          className={`block rounded-[3px] border transition-transform hover:scale-125 focus-visible:ring-2 focus-visible:ring-ring outline-none ${tileClass} ${colorClass}`}
                                        />
                                      }
                                    />
                                    <TooltipContent>
                                      <div className="space-y-0.5">
                                        <div className="font-medium">{dateLabel}</div>
                                        {slot.commits === 0 ? (
                                          <div className="text-[11px] opacity-80">
                                            Nenhum commit registrado
                                          </div>
                                        ) : (
                                          <div className="text-[11px] opacity-90">
                                            <strong>
                                              {slot.commits}{' '}
                                              {slot.commits === 1 ? 'commit' : 'commits'}
                                            </strong>{' '}
                                            · +{slot.insertions.toLocaleString('pt-BR')} / -
                                            {slot.deletions.toLocaleString('pt-BR')} linhas ·{' '}
                                            {slot.authorsCount}{' '}
                                            {slot.authorsCount === 1 ? 'autor' : 'autores'}
                                          </div>
                                        )}
                                      </div>
                                    </TooltipContent>
                                  </Tooltip>
                                )
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })()}
                </div>

                <div className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                  <span>Menos</span>
                  <span className="size-3 rounded-[3px] border border-border/50 bg-muted/70" />
                  <span className="size-3 rounded-[3px] border border-emerald-300/80 bg-emerald-200 dark:border-emerald-800/80 dark:bg-emerald-950" />
                  <span className="size-3 rounded-[3px] border border-emerald-500/60 bg-emerald-400/85 dark:border-emerald-700 dark:bg-emerald-800" />
                  <span className="size-3 rounded-[3px] border border-emerald-600/80 bg-emerald-500 dark:border-emerald-500 dark:bg-emerald-600" />
                  <span className="size-3 rounded-[3px] border border-emerald-800 bg-emerald-700 dark:border-emerald-300 dark:bg-emerald-400" />
                  <span>Mais</span>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Abas de Detalhamento Tabular */}
          <Tabs
            value={detailTab}
            onValueChange={(val) => setDetailTab(String(val))}
            className="space-y-4"
          >
            <TabsList>
              {mode === 'global' && (
                <TabsTrigger value="projects" className="gap-1.5">
                  <FolderGit2 className="size-4 text-orange-600 dark:text-orange-400" />
                  Por Repositório
                  <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                    {metrics.repositoryBreakdown.length}
                  </Badge>
                </TabsTrigger>
              )}
              <TabsTrigger value="branches" className="gap-1.5">
                <GitBranch className="size-4 text-orange-600 dark:text-orange-400" />
                Branches em Aberto
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {metrics.openBranches.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="authors" className="gap-1.5">
                <Users className="size-4 text-violet-600 dark:text-violet-400" />
                Usuários / Autores
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {metrics.authors.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="commits" className="gap-1.5">
                <GitCommitHorizontal className="size-4 text-sky-600 dark:text-sky-400" />
                Commits Recentes
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {metrics.recentCommits.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="hotfiles" className="gap-1.5">
                <Flame className="size-4 text-amber-600 dark:text-amber-400" />
                Arquivos Mais Alterados
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {metrics.hotFiles.length}
                </Badge>
              </TabsTrigger>
            </TabsList>

            {/* ABA EXCLUSIVA DO MODO GLOBAL: COMPARATIVO PROJETO A PROJETO */}
            {mode === 'global' && (
              <TabsContent value="projects">
                <Card>
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Comparativo Projeto a Projeto</CardTitle>
                      <CardDescription>
                        Clique em qualquer repositório para abrir a tela individual de métricas daquele projeto.
                      </CardDescription>
                    </div>
                    <div className="relative w-full sm:w-72">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        value={projectSearch}
                        onChange={(e) => setProjectSearch(e.target.value)}
                        placeholder="Filtrar repositório ou linguagem..."
                        className="pl-8"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div
                      className="max-h-[480px] overflow-auto"
                      tabIndex={0}
                      role="region"
                      aria-label="Comparativo de métricas por repositório"
                    >
                      <Table>
                        <TableHeader className="sticky top-0 z-10 bg-card">
                          <TableRow>
                            <TableHead>Repositório</TableHead>
                            <TableHead>Branch Base</TableHead>
                            <TableHead className="text-right">Commits</TableHead>
                            <TableHead className="text-right">Autores</TableHead>
                            <TableHead className="text-right">Inserções / Remoções</TableHead>
                            <TableHead className="text-right">Branches Abertas</TableHead>
                            <TableHead>Último Sync</TableHead>
                            {onSelectRepository && <TableHead className="text-right">Ação</TableHead>}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagedProjects.items.length === 0 ? (
                            <TableRow>
                              <TableCell
                                colSpan={onSelectRepository ? 8 : 7}
                                className="py-8 text-center text-sm text-muted-foreground"
                              >
                                Nenhum repositório corresponde ao filtro informado.
                              </TableCell>
                            </TableRow>
                          ) : (
                            pagedProjects.items.map((proj) => (
                              <TableRow
                                key={proj.repositoryId}
                                className={
                                  onSelectRepository ? 'cursor-pointer hover:bg-muted/50' : undefined
                                }
                                onClick={() => onSelectRepository?.(proj.repositoryId)}
                              >
                                <TableCell className="font-medium">
                                  <div className="flex items-center gap-2">
                                    <FolderGit2 className="size-4 shrink-0 text-orange-600 dark:text-orange-400" />
                                    <span>{proj.fullName}</span>
                                    {proj.language && (
                                      <Badge variant="secondary" className="text-[10px]">
                                        {proj.language}
                                      </Badge>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="font-mono text-xs text-muted-foreground">
                                  {proj.defaultBranch}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs font-medium">
                                  {proj.commits.toLocaleString('pt-BR')}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs">
                                  {proj.activeAuthors}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs">
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    +{formatCompactNumber(proj.insertions)}
                                  </span>{' '}
                                  /{' '}
                                  <span className="text-rose-600 dark:text-rose-400">
                                    -{formatCompactNumber(proj.deletions)}
                                  </span>
                                </TableCell>
                                <TableCell className="text-right text-xs">
                                  <span className="font-mono font-medium">
                                    {proj.openBranchesCount}
                                  </span>
                                  {proj.unmergedBranchesCount > 0 && (
                                    <span className="ml-1.5 text-muted-foreground">
                                      ({proj.unmergedBranchesCount} pend.)
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">
                                  {formatDateTime(proj.lastSyncedAt)}
                                </TableCell>
                                {onSelectRepository && (
                                  <TableCell
                                    className="text-right"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => onSelectRepository(proj.repositoryId)}
                                    >
                                      Ver projeto
                                      <ArrowUpRight className="ml-1 size-3.5" />
                                    </Button>
                                  </TableCell>
                                )}
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>

                    <TablePaginationBar
                      total={pagedProjects.total}
                      page={pagedProjects.page}
                      perPage={pagedProjects.perPage}
                      totalPages={pagedProjects.totalPages}
                      onPageChange={setProjectsPage}
                      onPerPageChange={setProjectsPerPage}
                    />
                  </CardContent>
                </Card>
              </TabsContent>
            )}

            {/* ABA: BRANCHES EM ABERTO */}
            <TabsContent value="branches">
              <Card>
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">Branches Remotas em Aberto</CardTitle>
                      <CardDescription>
                        Estado das branches sincronizadas em relação à branch principal de cada projeto.
                      </CardDescription>
                    </div>
                    <div className="relative w-full sm:w-72">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        value={branchSearch}
                        onChange={(e) => setBranchSearch(e.target.value)}
                        placeholder="Buscar branch, autor ou commit..."
                        className="pl-8"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={branchFilter === 'all' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setBranchFilter('all')}
                    >
                      Todas ({metrics.openBranches.length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={branchFilter === 'unmerged' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setBranchFilter('unmerged')}
                    >
                      Não mescladas ({metrics.openBranches.filter((b) => !b.isMerged).length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={branchFilter === 'merged' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setBranchFilter('merged')}
                    >
                      Já mescladas ({metrics.openBranches.filter((b) => b.isMerged).length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={branchFilter === 'stale' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setBranchFilter('stale')}
                    >
                      Obsoletas &gt;30d ({metrics.openBranches.filter((b) => b.isStale).length})
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    className="max-h-[480px] overflow-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="Lista de branches remotas em aberto"
                  >
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-card">
                        <TableRow>
                          <TableHead>Branch</TableHead>
                          {mode === 'global' && <TableHead>Repositório</TableHead>}
                          <TableHead>Status vs Base</TableHead>
                          <TableHead>Divergência</TableHead>
                          <TableHead>Último Autor</TableHead>
                          <TableHead>Atividade</TableHead>
                          <TableHead>Último Commit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedBranches.items.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={mode === 'global' ? 7 : 6}
                              className="py-8 text-center text-sm text-muted-foreground"
                            >
                              {metrics.openBranches.length === 0
                                ? 'Nenhuma branch adicional aberta além da branch padrão.'
                                : 'Nenhuma branch corresponde ao filtro selecionado.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          pagedBranches.items.map((br) => (
                            <TableRow key={`${br.repositoryId}::${br.name}`}>
                              <TableCell className="font-mono text-xs font-medium">
                                <div className="flex items-center gap-1.5">
                                  <GitBranch className="size-3.5 shrink-0 text-orange-600 dark:text-orange-400" />
                                  {br.branchUrl ? (
                                    <a
                                      href={br.branchUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 hover:text-primary hover:underline"
                                    >
                                      <span>{br.name}</span>
                                      <ExternalLink className="size-3 opacity-70" />
                                    </a>
                                  ) : (
                                    <span>{br.name}</span>
                                  )}
                                </div>
                              </TableCell>
                              {mode === 'global' && (
                                <TableCell className="text-xs">
                                  {onSelectRepository ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectRepository(br.repositoryId)}
                                      className="font-medium hover:text-primary hover:underline"
                                    >
                                      {br.repositoryName}
                                    </button>
                                  ) : (
                                    br.repositoryName
                                  )}
                                </TableCell>
                              )}
                              <TableCell>
                                <div className="flex flex-wrap items-center gap-1">
                                  {br.isMerged ? (
                                    <Badge
                                      variant="secondary"
                                      className="text-[10px] text-emerald-700 dark:text-emerald-400"
                                    >
                                      Já na {br.defaultBranch}
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="border-sky-500/40 text-[10px] text-sky-700 dark:text-sky-400"
                                    >
                                      Pendente de merge
                                    </Badge>
                                  )}
                                  {br.isStale && (
                                    <Badge
                                      variant="outline"
                                      className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400"
                                    >
                                      Obsoleta
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {br.aheadCount !== null || br.behindCount !== null ? (
                                  <span title={`À frente (+${br.aheadCount ?? 0}) / Atrás (-${br.behindCount ?? 0}) de ${br.defaultBranch}`}>
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      +{br.aheadCount ?? 0}
                                    </span>
                                    <span className="mx-1 text-muted-foreground">/</span>
                                    <span className="text-muted-foreground">
                                      -{br.behindCount ?? 0}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                <div className="font-medium">{br.authorName}</div>
                                {br.authorEmail && (
                                  <div className="text-[11px] text-muted-foreground">
                                    {br.authorEmail}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                <div>{formatRelativeAge(br.ageDays)}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  {formatDateTime(br.lastCommitAt)}
                                </div>
                              </TableCell>
                              <TableCell className="max-w-xs truncate text-xs text-muted-foreground" title={br.subject}>
                                <span className="mr-1.5 font-mono text-foreground">{br.shortSha}</span>
                                {br.subject}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <TablePaginationBar
                    total={pagedBranches.total}
                    page={pagedBranches.page}
                    perPage={pagedBranches.perPage}
                    totalPages={pagedBranches.totalPages}
                    onPageChange={setBranchesPage}
                    onPerPageChange={setBranchesPerPage}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA: USUÁRIOS / AUTORES */}
            <TabsContent value="authors">
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">Ranking de Usuários que Commitaram</CardTitle>
                    <CardDescription>
                      Volume de commits, participação percentual, linhas inseridas/removidas e frequência por autor.
                    </CardDescription>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                    <Input
                      value={authorSearch}
                      onChange={(e) => setAuthorSearch(e.target.value)}
                      placeholder="Buscar por nome ou e-mail..."
                      className="pl-8"
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    className="max-h-[480px] overflow-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="Ranking de autores de commits"
                  >
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-card">
                        <TableRow>
                          <TableHead>Usuário</TableHead>
                          <TableHead>Participação</TableHead>
                          <TableHead className="text-right">Commits</TableHead>
                          <TableHead className="text-right">Inserções</TableHead>
                          <TableHead className="text-right">Remoções</TableHead>
                          <TableHead className="text-right">Arquivos</TableHead>
                          <TableHead className="text-right">Dias Ativos</TableHead>
                          {mode === 'global' && <TableHead className="text-right">Projetos</TableHead>}
                          <TableHead>Último Commit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedAuthors.items.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={mode === 'global' ? 9 : 8}
                              className="py-8 text-center text-sm text-muted-foreground"
                            >
                              Nenhum autor encontrado para os filtros aplicados.
                            </TableCell>
                          </TableRow>
                        ) : (
                          pagedAuthors.items.map((author) => (
                            <TableRow key={`${author.email}::${author.name}`}>
                              <TableCell>
                                <div className="flex items-center gap-2.5">
                                  <Avatar className="size-7 rounded-md">
                                    <AvatarFallback className="rounded-md text-[11px] font-medium">
                                      {getInitials(author.name, author.email)}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <div className="text-xs font-medium">{author.name}</div>
                                    {author.email && (
                                      <div className="font-mono text-[11px] text-muted-foreground">
                                        {author.email}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="min-w-32">
                                <div className="flex items-center gap-2">
                                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                                    <div
                                      className="h-full bg-violet-500"
                                      style={{ width: `${Math.min(100, author.sharePct)}%` }}
                                    />
                                  </div>
                                  <span className="font-mono text-xs text-muted-foreground">
                                    {author.sharePct}%
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs font-medium">
                                {author.commits.toLocaleString('pt-BR')}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs text-emerald-600 dark:text-emerald-400">
                                +{author.insertions.toLocaleString('pt-BR')}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs text-rose-600 dark:text-rose-400">
                                -{author.deletions.toLocaleString('pt-BR')}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs">
                                {author.filesTouched.toLocaleString('pt-BR')}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs">
                                {author.activeDays}
                              </TableCell>
                              {mode === 'global' && (
                                <TableCell className="text-right font-mono text-xs">
                                  {author.repositoriesCount}
                                </TableCell>
                              )}
                              <TableCell className="text-xs text-muted-foreground">
                                {formatDateTime(author.lastCommitAt)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <TablePaginationBar
                    total={pagedAuthors.total}
                    page={pagedAuthors.page}
                    perPage={pagedAuthors.perPage}
                    totalPages={pagedAuthors.totalPages}
                    onPageChange={setAuthorsPage}
                    onPerPageChange={setAuthorsPerPage}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA: COMMITS RECENTES */}
            <TabsContent value="commits">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {branchScope === 'default'
                      ? 'Últimos Commits que Entraram na Branch Principal'
                      : 'Últimos Commits Registrados'}
                  </CardTitle>
                  <CardDescription>
                    Histórico recente com volume de linhas adicionadas/removidas e arquivos impactados.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div
                    className="max-h-[480px] overflow-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="Últimos commits registrados"
                  >
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-card">
                        <TableRow>
                          <TableHead>Commit</TableHead>
                          {mode === 'global' && <TableHead>Repositório</TableHead>}
                          <TableHead>Mensagem</TableHead>
                          <TableHead>Autor</TableHead>
                          <TableHead className="text-right">Alterações</TableHead>
                          <TableHead>Data / Hora</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedCommits.items.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={mode === 'global' ? 6 : 5}
                              className="py-8 text-center text-sm text-muted-foreground"
                            >
                              Nenhum commit encontrado neste período.
                            </TableCell>
                          </TableRow>
                        ) : (
                          pagedCommits.items.map((cm) => (
                            <TableRow key={`${cm.repositoryId}::${cm.sha}`}>
                              <TableCell className="font-mono text-xs">
                                <div className="flex items-center gap-1.5">
                                  {cm.isMerge ? (
                                    <GitMerge className="size-3.5 text-violet-600 dark:text-violet-400" />
                                  ) : (
                                    <GitCommitHorizontal className="size-3.5 text-sky-600 dark:text-sky-400" />
                                  )}
                                  {cm.commitUrl ? (
                                    <a
                                      href={cm.commitUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 font-medium hover:text-primary hover:underline"
                                    >
                                      {cm.shortSha}
                                      <ExternalLink className="size-3 opacity-70" />
                                    </a>
                                  ) : (
                                    <span>{cm.shortSha}</span>
                                  )}
                                </div>
                              </TableCell>
                              {mode === 'global' && (
                                <TableCell className="text-xs">
                                  {onSelectRepository ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectRepository(cm.repositoryId)}
                                      className="font-medium hover:text-primary hover:underline"
                                    >
                                      {cm.repositoryName}
                                    </button>
                                  ) : (
                                    cm.repositoryName
                                  )}
                                </TableCell>
                              )}
                              <TableCell className="max-w-md truncate text-xs" title={cm.subject}>
                                {cm.isMerge && (
                                  <Badge variant="outline" className="mr-1.5 text-[10px]">
                                    Merge
                                  </Badge>
                                )}
                                <span>{cm.subject}</span>
                              </TableCell>
                              <TableCell className="text-xs">{cm.authorName}</TableCell>
                              <TableCell className="text-right font-mono text-xs">
                                {cm.filesChanged > 0 ? (
                                  <span>
                                    <span className="text-emerald-600 dark:text-emerald-400">
                                      +{cm.insertions}
                                    </span>{' '}
                                    /{' '}
                                    <span className="text-rose-600 dark:text-rose-400">
                                      -{cm.deletions}
                                    </span>{' '}
                                    <span className="text-muted-foreground">
                                      ({cm.filesChanged} arq.)
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {formatDateTime(cm.committedAt)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <TablePaginationBar
                    total={pagedCommits.total}
                    page={pagedCommits.page}
                    perPage={pagedCommits.perPage}
                    totalPages={pagedCommits.totalPages}
                    onPageChange={commitsPag.setPage}
                    onPerPageChange={commitsPag.setPerPage}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA: HOTSPOTS (ARQUIVOS MAIS ALTERADOS) */}
            <TabsContent value="hotfiles">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Hotspots — Arquivos com Maior Frequência de Alteração
                  </CardTitle>
                  <CardDescription>
                    Arquivos mais tocados por commits no período analisado, úteis para identificar pontos críticos de manutenção.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div
                    className="max-h-[480px] overflow-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="Arquivos mais alterados no período"
                  >
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-card">
                        <TableRow>
                          <TableHead>Arquivo</TableHead>
                          {mode === 'global' && <TableHead>Repositório</TableHead>}
                          <TableHead className="text-right">Commits</TableHead>
                          <TableHead className="text-right">Inserções</TableHead>
                          <TableHead className="text-right">Remoções</TableHead>
                          <TableHead className="text-right">Churn Total</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedHotFiles.items.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={mode === 'global' ? 6 : 5}
                              className="py-8 text-center text-sm text-muted-foreground"
                            >
                              Nenhuma alteração de arquivo registrada no período.
                            </TableCell>
                          </TableRow>
                        ) : (
                          pagedHotFiles.items.map((file) => (
                            <TableRow key={`${file.repositoryId}::${file.path}`}>
                              <TableCell className="max-w-md truncate font-mono text-xs" title={file.path}>
                                <div className="flex items-center gap-1.5">
                                  <FileCode2 className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                                  <span className="truncate">{file.path}</span>
                                </div>
                              </TableCell>
                              {mode === 'global' && (
                                <TableCell className="text-xs">
                                  {onSelectRepository ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectRepository(file.repositoryId)}
                                      className="font-medium hover:text-primary hover:underline"
                                    >
                                      {file.repositoryName}
                                    </button>
                                  ) : (
                                    file.repositoryName
                                  )}
                                </TableCell>
                              )}
                              <TableCell className="text-right font-mono text-xs font-medium">
                                {file.commits}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs text-emerald-600 dark:text-emerald-400">
                                +{file.insertions.toLocaleString('pt-BR')}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs text-rose-600 dark:text-rose-400">
                                -{file.deletions.toLocaleString('pt-BR')}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs">
                                {file.churn.toLocaleString('pt-BR')}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <TablePaginationBar
                    total={pagedHotFiles.total}
                    page={pagedHotFiles.page}
                    perPage={pagedHotFiles.perPage}
                    totalPages={pagedHotFiles.totalPages}
                    onPageChange={hotfilesPag.setPage}
                    onPerPageChange={hotfilesPag.setPerPage}
                  />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  )
}
