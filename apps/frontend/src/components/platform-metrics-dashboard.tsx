import { useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock,
  FileCode2,
  FileText,
  Filter,
  FlaskConical,
  Gauge,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  Webhook,
  Zap,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from 'recharts'
import { LoadingState } from '@/components/loading-state'
import { TablePaginationBar } from '@/components/table-pagination-bar'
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
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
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
import {
  paginateClientList,
  usePersistedListFilters,
} from '@/contexts/list-state-context'
import { ApiProviderIcon } from '@/lib/ai-provider-catalog'
import type {
  ExecutionMode,
  MetricsTimelineGranularity,
  PlatformCalendarDay,
  PlatformDiagnosticItem,
  PlatformMetricsResponse,
  PlatformMetricsSourceScope,
} from '@/lib/api'

const METRICS_PERIOD_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 7, label: 'Últimos 7 dias' },
  { value: 30, label: 'Últimos 30 dias' },
  { value: 90, label: 'Últimos 90 dias' },
  { value: 180, label: 'Últimos 6 meses' },
  { value: 365, label: 'Último ano (365d)' },
  { value: 0, label: 'Todo o histórico' },
]

const timelineStatusChartConfig = {
  successCount: {
    label: 'Sucesso',
    theme: { light: '#059669', dark: '#34d399' },
  },
  alertCount: {
    label: 'Alerta',
    theme: { light: '#d97706', dark: '#fbbf24' },
  },
  failedCount: {
    label: 'Falha',
    theme: { light: '#e11d48', dark: '#fb7185' },
  },
  otherCount: {
    label: 'Outros (Fila/Cancel.)',
    theme: { light: '#64748b', dark: '#94a3b8' },
  },
} satisfies ChartConfig

const timelineResolutionChartConfig = {
  openCount: {
    label: 'Em aberto (dar atenção)',
    theme: { light: '#d97706', dark: '#fbbf24' },
  },
  resolvedCount: {
    label: 'Já resolvidas',
    theme: { light: '#059669', dark: '#34d399' },
  },
} satisfies ChartConfig

const timelineArtifactsChartConfig = {
  artifactsCount: {
    label: 'Artefatos gerados',
    theme: { light: '#c026d3', dark: '#e879f9' },
  },
  executionsWithArtifacts: {
    label: 'Execuções c/ artefatos',
    theme: { light: '#7c3aed', dark: '#a78bfa' },
  },
} satisfies ChartConfig

const hourlyChartConfig = {
  automatedCount: {
    label: 'Automático (Cron / Webhook / API)',
    theme: { light: '#0284c7', dark: '#38bdf8' },
  },
  manualCount: {
    label: 'Interativo (Manual / Playground)',
    theme: { light: '#7c3aed', dark: '#a78bfa' },
  },
} satisfies ChartConfig

const weekdayChartConfig = {
  executions: {
    label: 'Execuções no dia',
    theme: { light: '#0d9488', dark: '#2dd4bf' },
  },
} satisfies ChartConfig

const topModelsChartConfig = {
  executions: {
    label: 'Execuções com o modelo',
    theme: { light: '#4f46e5', dark: '#818cf8' },
  },
} satisfies ChartConfig

const topAutomationsChartConfig = {
  successCount: {
    label: 'Sucesso',
    theme: { light: '#059669', dark: '#34d399' },
  },
  alertCount: {
    label: 'Alerta',
    theme: { light: '#d97706', dark: '#fbbf24' },
  },
  failedCount: {
    label: 'Falha',
    theme: { light: '#e11d48', dark: '#fb7185' },
  },
} satisfies ChartConfig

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

function formatDurationHuman(ms: number | null): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  if (ms < 1000) return `${Math.round(ms)}ms`
  const totalSec = ms / 1000
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`
  const totalMin = Math.floor(totalSec / 60)
  const remSec = Math.round(totalSec % 60)
  if (totalMin < 60) {
    return remSec > 0 ? `${totalMin}m ${remSec}s` : `${totalMin}min`
  }
  const hours = Math.floor(totalMin / 60)
  const remMin = totalMin % 60
  if (hours < 24) {
    return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`
  }
  const days = (hours / 24).toFixed(1)
  return `${days}d`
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

function getExecutionModeLabel(mode: ExecutionMode): string {
  switch (mode) {
    case 'AI_PROMPT':
      return 'Prompt IA'
    case 'HYBRID_SCRIPT_THEN_AI':
      return 'Híbrido (Bash + IA)'
    case 'SCRIPT_ONLY':
      return 'Script Bash'
    default:
      return mode
  }
}

function truncateChartLabel(text: string, maxLen = 24): string {
  const clean = (text || '').trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, maxLen - 1)}…`
}

function formatCalendarDayPt(dateKey: string, weekday: number): string {
  const [y, m, d] = dateKey.split('-')
  const dayName = CALENDAR_WEEKDAYS_PT[weekday]?.full ?? ''
  return `${dayName}, ${d}/${m}/${y}`
}

function getPunchcardLevelClass(count: number, maxCount: number): string {
  if (count <= 0 || maxCount <= 0) {
    return 'bg-muted/50 border-border/40 text-transparent'
  }
  const ratio = count / maxCount
  if (ratio <= 0.25) {
    return 'bg-teal-500/20 border-teal-500/30 text-teal-900 dark:text-teal-200'
  }
  if (ratio <= 0.5) {
    return 'bg-teal-500/45 border-teal-500/50 text-teal-950 dark:text-teal-100'
  }
  if (ratio <= 0.75) {
    return 'bg-teal-600/80 border-teal-500 text-white'
  }
  return 'bg-teal-600 border-teal-400 text-white font-semibold shadow-xs'
}

function getContributionTileClass(count: number, maxCount: number): string {
  if (count <= 0 || maxCount <= 0) {
    return 'bg-muted/70 border-border/50'
  }
  const ratio = count / maxCount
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

function getDiagnosticStyle(severity: PlatformDiagnosticItem['severity']) {
  switch (severity) {
    case 'critical':
      return {
        card: 'border-rose-500/35 bg-rose-500/8',
        badge: 'text-rose-700 dark:text-rose-300 border-rose-500/40 bg-rose-500/15',
        icon: <AlertCircle className="size-4 shrink-0 text-rose-600 dark:text-rose-400" />,
      }
    case 'warning':
      return {
        card: 'border-amber-500/35 bg-amber-500/8',
        badge: 'text-amber-800 dark:text-amber-300 border-amber-500/40 bg-amber-500/15',
        icon: <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />,
      }
    case 'positive':
      return {
        card: 'border-emerald-500/35 bg-emerald-500/8',
        badge: 'text-emerald-800 dark:text-emerald-300 border-emerald-500/40 bg-emerald-500/15',
        icon: <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />,
      }
    case 'info':
    default:
      return {
        card: 'border-sky-500/30 bg-sky-500/8',
        badge: 'text-sky-800 dark:text-sky-300 border-sky-500/40 bg-sky-500/15',
        icon: <Sparkles className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />,
      }
  }
}

export interface PlatformMetricsDashboardProps {
  metrics: PlatformMetricsResponse | null
  loading: boolean
  refreshing?: boolean
  days: number
  onDaysChange: (days: number) => void
  sourceScope: PlatformMetricsSourceScope
  onSourceScopeChange: (scope: PlatformMetricsSourceScope) => void
  excludeSkipped: boolean
  onExcludeSkippedChange: (exclude: boolean) => void
  onRefresh: () => void
  onOpenExecutionsList?: () => void
  onOpenAutomationsList?: () => void
  onOpenArtifactsList?: () => void
  onOpenChannelsList?: () => void
}

type AutomationQuickFilter =
  | 'all'
  | 'executed'
  | 'unused'
  | 'open_attention'
  | 'with_artifacts'
  | 'with_failures'

export function PlatformMetricsDashboard({
  metrics,
  loading,
  refreshing = false,
  days,
  onDaysChange,
  sourceScope,
  onSourceScopeChange,
  excludeSkipped,
  onExcludeSkippedChange,
  onRefresh,
  onOpenExecutionsList,
  onOpenAutomationsList,
  onOpenArtifactsList,
  onOpenChannelsList,
}: PlatformMetricsDashboardProps) {
  const [timelineMode, setTimelineMode] = useState<'status' | 'resolution' | 'artifacts'>('status')
  const [detailTab, setDetailTab] = useState<string>('automations')

  const {
    search: autoSearch,
    setSearch: setAutoSearch,
    filterValues: autoFilterState,
    setFilterValues: setAutoFilterState,
    page: autosPage,
    setPage: setAutosPage,
    perPage: autosPerPage,
    setPerPage: setAutosPerPage,
  } = usePersistedListFilters('platform_metrics_automations')

  const autoQuickFilter =
    (autoFilterState.state as AutomationQuickFilter) || 'all'
  const setAutoQuickFilter = (next: AutomationQuickFilter) =>
    setAutoFilterState(next === 'all' ? {} : { state: next })

  const {
    search: modelSearch,
    setSearch: setModelSearch,
    page: modelsPage,
    setPage: setModelsPage,
    perPage: modelsPerPage,
    setPerPage: setModelsPerPage,
  } = usePersistedListFilters('platform_metrics_models')

  const selectedPeriodLabel =
    METRICS_PERIOD_OPTIONS.find((opt) => opt.value === days)?.label ?? 'Últimos 90 dias'

  const selectedScopeLabel = useMemo(() => {
    if (sourceScope === 'all') return 'Todas as origens (Automações + Playground)'
    if (sourceScope === 'automations') return 'Apenas Automações cadastradas'
    if (sourceScope === 'playground') return 'Apenas Playground (volátil)'
    const found = metrics?.scope.automations.find((a) => a.id === sourceScope)
    return found ? `Automação: ${found.name}` : 'Automação selecionada'
  }, [sourceScope, metrics?.scope.automations])

  const punchcardGrid = useMemo(() => {
    const matrix: number[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 0),
    )
    if (!metrics) return matrix
    for (const cell of metrics.punchcard.cells) {
      if (cell.day >= 0 && cell.day < 7 && cell.hour >= 0 && cell.hour < 24) {
        matrix[cell.day][cell.hour] = cell.executions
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
        slots: Array<PlatformCalendarDay | null>
      }>
    }

    const rawWeeks: Array<Array<PlatformCalendarDay | null>> = []
    let currentSlots: Array<PlatformCalendarDay | null> = Array.from(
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

  const topModelsChartData = useMemo(() => {
    if (!metrics) return []
    return metrics.models.slice(0, 8).map((m) => ({
      ...m,
      shortModel: truncateChartLabel(m.model, 24),
    }))
  }, [metrics])

  const topAutomationsChartData = useMemo(() => {
    if (!metrics) return []
    return metrics.automations
      .filter((a) => a.executions > 0)
      .slice(0, 8)
      .map((a) => ({
        ...a,
        shortName: truncateChartLabel(a.isPlayground ? 'Playground' : a.name, 24),
      }))
  }, [metrics])

  const filteredAutomations = useMemo(() => {
    if (!metrics) return []
    const q = autoSearch.trim().toLowerCase()
    return metrics.automations.filter((a) => {
      if (autoQuickFilter === 'executed' && a.executions === 0) return false
      if (autoQuickFilter === 'unused' && (a.executions > 0 || a.isPlayground)) return false
      if (autoQuickFilter === 'open_attention' && a.openCount === 0) return false
      if (autoQuickFilter === 'with_artifacts' && a.artifactsCount === 0) return false
      if (autoQuickFilter === 'with_failures' && a.failedCount + a.alertCount === 0) return false
      if (!q) return true
      return (
        a.name.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        (a.configuredModel || '').toLowerCase().includes(q) ||
        (a.configuredProviderName || '').toLowerCase().includes(q)
      )
    })
  }, [metrics, autoQuickFilter, autoSearch])

  const filteredModels = useMemo(() => {
    if (!metrics) return []
    const q = modelSearch.trim().toLowerCase()
    if (!q) return metrics.models
    return metrics.models.filter(
      (m) =>
        m.model.toLowerCase().includes(q) ||
        m.providerName.toLowerCase().includes(q) ||
        m.providerSlug.toLowerCase().includes(q),
    )
  }, [metrics, modelSearch])

  const artifactProducingAutomations = useMemo(() => {
    if (!metrics) return []
    return metrics.automations
      .filter((a) => a.artifactsCount > 0 || a.artifactsEnabled)
      .sort((a, b) => b.artifactsCount - a.artifactsCount || b.executions - a.executions)
  }, [metrics])

  const pagedAutomations = useMemo(
    () => paginateClientList(filteredAutomations, autosPage, autosPerPage),
    [filteredAutomations, autosPage, autosPerPage],
  )

  const pagedModels = useMemo(
    () => paginateClientList(filteredModels, modelsPage, modelsPerPage),
    [filteredModels, modelsPage, modelsPerPage],
  )

  const handleDiagnosticAction = (target?: PlatformDiagnosticItem['actionTarget']) => {
    if (target === 'executions_open') onOpenExecutionsList?.()
    else if (target === 'automations') onOpenAutomationsList?.()
    else if (target === 'artifacts') onOpenArtifactsList?.()
    else if (target === 'channels') onOpenChannelsList?.()
  }

  const s = metrics?.summary
  const statusBarTotal = (s?.successCount ?? 0) + (s?.alertCount ?? 0) + (s?.failedCount ?? 0)
  const successBarPct =
    statusBarTotal > 0 ? ((s?.successCount ?? 0) / statusBarTotal) * 100 : 0
  const alertBarPct =
    statusBarTotal > 0 ? ((s?.alertCount ?? 0) / statusBarTotal) * 100 : 0
  const failedBarPct =
    statusBarTotal > 0 ? ((s?.failedCount ?? 0) / statusBarTotal) * 100 : 0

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
              <Filter className="size-4 text-muted-foreground" />
              <Select
                value={sourceScope}
                onValueChange={(val) => {
                  if (!val) return
                  onSourceScopeChange(val)
                }}
              >
                <SelectTrigger className="w-72">
                  <SelectValue>{selectedScopeLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectLabel>Escopo Geral</SelectLabel>
                    <SelectItem value="all">
                      Todas as origens (Automações + Playground)
                    </SelectItem>
                    <SelectItem value="automations">
                      Apenas Automações cadastradas
                    </SelectItem>
                    <SelectItem value="playground">
                      Apenas Playground (volátil)
                    </SelectItem>
                  </SelectGroup>
                  {metrics && metrics.scope.automations.length > 0 && (
                    <>
                      <SelectSeparator />
                      <SelectGroup>
                        <SelectLabel>Filtrar por Automação</SelectLabel>
                        {metrics.scope.automations.map((auto) => (
                          <SelectItem key={auto.id} value={auto.id}>
                            {auto.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </>
                  )}
                </SelectContent>
              </Select>
              {sourceScope !== 'all' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs text-muted-foreground"
                  onClick={() => onSourceScopeChange('all')}
                >
                  Limpar escopo
                </Button>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs select-none">
              <Switch
                size="sm"
                checked={excludeSkipped}
                onCheckedChange={(checked) => onExcludeSkippedChange(Boolean(checked))}
              />
              <span>Ocultar webhooks ignorados (0 tokens)</span>
              {excludeSkipped && (metrics?.summary.observedSkippedExecutions ?? 0) > 0 && (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                  -{metrics?.summary.observedSkippedExecutions}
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
      ) : !metrics ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Não foi possível carregar as métricas da plataforma. Tente atualizar a leitura.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* 5 KPIs Principais do Trigger Ops */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {/* KPI 1: Execuções */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Execuções</CardTitle>
                <Activity className="size-4 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-semibold tabular-nums">
                    {metrics.summary.totalExecutions.toLocaleString('pt-BR')}
                  </span>
                  {metrics.summary.totalExecutions > 0 && (
                    <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      {metrics.summary.successRatePct}% sucesso
                    </span>
                  )}
                </div>
                <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  {successBarPct > 0 && (
                    <div
                      className="bg-emerald-500 transition-all"
                      style={{ width: `${successBarPct}%` }}
                    />
                  )}
                  {alertBarPct > 0 && (
                    <div
                      className="bg-amber-500 transition-all"
                      style={{ width: `${alertBarPct}%` }}
                    />
                  )}
                  {failedBarPct > 0 && (
                    <div
                      className="bg-rose-500 transition-all"
                      style={{ width: `${failedBarPct}%` }}
                    />
                  )}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {metrics.summary.successCount.toLocaleString('pt-BR')} ok
                  </span>{' '}
                  ·{' '}
                  <span className="text-amber-600 dark:text-amber-400">
                    {metrics.summary.alertCount.toLocaleString('pt-BR')} alerta
                  </span>{' '}
                  ·{' '}
                  <span className="text-rose-600 dark:text-rose-400">
                    {metrics.summary.failedCount.toLocaleString('pt-BR')} falha
                  </span>
                </p>
              </CardContent>
            </Card>

            {/* KPI 2: Em Aberto vs. Resolvidas */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">
                  Em Aberto vs. Resolvidas
                </CardTitle>
                <AlertTriangle
                  className={`size-4 ${
                    metrics.summary.openCriticalCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : metrics.summary.openExecutionsCount > 0
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-baseline gap-1.5 tabular-nums">
                  <span className="text-2xl font-semibold text-amber-600 dark:text-amber-400">
                    {metrics.summary.openExecutionsCount.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs text-muted-foreground">abertas</span>
                  <span className="text-sm text-muted-foreground">/</span>
                  <span className="text-xl font-semibold text-emerald-600 dark:text-emerald-400">
                    {metrics.summary.resolvedExecutionsCount.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs text-muted-foreground">resolvidas</span>
                </div>
                <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  {metrics.summary.totalExecutions > 0 && (
                    <>
                      <div
                        className="bg-emerald-500 transition-all"
                        style={{ width: `${metrics.summary.resolutionRatePct}%` }}
                      />
                      <div
                        className={
                          metrics.summary.openCriticalCount > 0
                            ? 'bg-rose-500 transition-all'
                            : 'bg-amber-500 transition-all'
                        }
                        style={{
                          width: `${Math.max(0, 100 - metrics.summary.resolutionRatePct)}%`,
                        }}
                      />
                    </>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {metrics.summary.resolutionRatePct}% resolvidas no período
                </p>
              </CardContent>
            </Card>

            {/* KPI 3: Modelos de IA */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Modelos de IA</CardTitle>
                <Bot className="size-4 text-indigo-600 dark:text-indigo-400" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-2xl font-semibold">
                    {metrics.summary.distinctModelsCount.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    modelo(s) usado(s)
                  </span>
                </div>
                <p className="mt-1.5 truncate text-xs text-muted-foreground">
                  {metrics.summary.topModel ? (
                    <>
                      Top:{' '}
                      <strong className="font-mono text-foreground">
                        {metrics.summary.topModel.model}
                      </strong>{' '}
                      ({metrics.summary.topModel.executions}x)
                    </>
                  ) : (
                    'Nenhum modelo acionado'
                  )}
                </p>
              </CardContent>
            </Card>

            {/* KPI 4: Automações Acionadas */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Automações</CardTitle>
                <FileCode2 className="size-4 text-violet-600 dark:text-violet-400" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-2xl font-semibold">
                    {metrics.summary.executedAutomationsCount.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    de {metrics.summary.totalCatalogAutomationsCount} executadas
                  </span>
                </div>
                <p className="mt-1.5 truncate text-xs text-muted-foreground">
                  {metrics.summary.topAutomation ? (
                    <>
                      Top:{' '}
                      <strong className="text-foreground">
                        {metrics.summary.topAutomation.name}
                      </strong>{' '}
                      ({metrics.summary.topAutomation.executions}x)
                    </>
                  ) : (
                    'Nenhuma automação executada'
                  )}
                </p>
              </CardContent>
            </Card>

            {/* KPI 5: Artefatos & Automações Geradoras */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium">Artefatos</CardTitle>
                <FileText className="size-4 text-fuchsia-600 dark:text-fuchsia-400" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-2xl font-semibold">
                    {metrics.summary.totalArtifactsCount.toLocaleString('pt-BR')}
                  </span>
                  <span className="text-xs text-muted-foreground">gerado(s)</span>
                </div>
                <p className="mt-1.5 truncate text-xs text-muted-foreground">
                  Por{' '}
                  <strong className="text-foreground">
                    {metrics.summary.automationsWithArtifactsCount} automação(ões)
                  </strong>
                  {metrics.summary.playgroundGeneratedArtifacts ? ' + Playground' : ''}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Faixa Diagnóstica: Perfil de Acionamento & Lacunas Operacionais */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div className="space-y-0.5">
                <CardTitle className="flex items-center gap-2 text-sm font-medium">
                  <Gauge className="size-4 text-teal-600 dark:text-teal-400" />
                  Diagnóstico &amp; Pontos de Atenção
                </CardTitle>
                <CardDescription className="text-xs">
                  Gatilhos utilizados e lacunas detectadas no período
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="text-xs">
                  {metrics.summary.automatedSharePct}% acionamento automático (Cron/Webhook/API)
                </Badge>
                {metrics.summary.deliveries.total > 0 && (
                  <Badge
                    variant="outline"
                    className={`text-xs ${
                      metrics.summary.deliveries.failed > 0
                        ? 'border-amber-500/50 text-amber-700 dark:text-amber-300'
                        : 'text-muted-foreground'
                    }`}
                  >
                    Entregas: {metrics.summary.deliveries.sent}/{metrics.summary.deliveries.total}{' '}
                    enviadas
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Barra de Gatilhos */}
              {metrics.summary.totalExecutions > 0 && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      Distribuição por origem de disparo
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted-foreground">
                      {metrics.triggers
                        .filter((t) => t.executions > 0)
                        .map((t) => (
                          <span key={t.triggerType} className="inline-flex items-center gap-1">
                            <span
                              className={`inline-block size-2 rounded-full ${
                                t.triggerType === 'CRON'
                                  ? 'bg-sky-500'
                                  : t.triggerType === 'WEBHOOK'
                                    ? 'bg-teal-500'
                                    : t.triggerType === 'API'
                                      ? 'bg-indigo-500'
                                      : t.triggerType === 'PLAYGROUND'
                                        ? 'bg-pink-500'
                                        : 'bg-violet-500'
                              }`}
                            />
                            {t.label}: <strong className="text-foreground">{t.executions}</strong> (
                            {t.sharePct}%)
                          </span>
                        ))}
                    </div>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                    {metrics.triggers
                      .filter((t) => t.executions > 0)
                      .map((t) => {
                        const cls =
                          t.triggerType === 'CRON'
                            ? 'bg-sky-500'
                            : t.triggerType === 'WEBHOOK'
                              ? 'bg-teal-500'
                              : t.triggerType === 'API'
                                ? 'bg-indigo-500'
                                : t.triggerType === 'PLAYGROUND'
                                  ? 'bg-pink-500'
                                  : 'bg-violet-500'
                        return (
                          <div
                            key={t.triggerType}
                            className={`${cls} transition-all`}
                            style={{
                              width: `${(t.executions / metrics.summary.totalExecutions) * 100}%`,
                            }}
                            title={`${t.label}: ${t.executions} execuções (${t.sharePct}%)`}
                          />
                        )
                      })}
                  </div>
                </div>
              )}

              {/* Cards de Diagnósticos / Lacunas */}
              {metrics.diagnostics.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>
                    Nenhuma lacuna operacional, falha recorrente ou pendência crítica identificada no período selecionado.
                  </span>
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {metrics.diagnostics.map((diag) => {
                    const style = getDiagnosticStyle(diag.severity)
                    return (
                      <div
                        key={diag.id}
                        className={`flex flex-col justify-between gap-2 rounded-lg border p-3 ${style.card}`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-semibold">
                              {style.icon}
                              <span>{diag.title}</span>
                            </div>
                            {diag.actionTarget && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-6 shrink-0 px-2 text-[11px]"
                                onClick={() => handleDiagnosticAction(diag.actionTarget)}
                              >
                                Abrir
                                <ArrowUpRight className="ml-0.5 size-3" />
                              </Button>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">{diag.description}</p>
                        </div>
                        {diag.affectedNames.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {diag.affectedNames.map((name) => (
                              <Badge
                                key={name}
                                variant="outline"
                                className={`px-1.5 py-0 text-[10px] font-normal ${style.badge}`}
                              >
                                {name}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Série Temporal: Status / Atenção & Resolução / Artefatos */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">
                  {timelineMode === 'status'
                    ? 'Evolução de Execuções por Resultado'
                    : timelineMode === 'resolution'
                      ? 'Evolução de Execuções em Aberto vs. Resolvidas'
                      : 'Produção de Artefatos ao Longo do Tempo'}
                </CardTitle>
                <CardDescription>
                  {getGranularityLabel(metrics.timeline.granularity)} · {selectedScopeLabel}
                </CardDescription>
              </div>
              <div className="inline-flex flex-wrap rounded-lg border bg-muted/50 p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={timelineMode === 'status' ? 'secondary' : 'ghost'}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setTimelineMode('status')}
                >
                  Resultados
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={timelineMode === 'resolution' ? 'secondary' : 'ghost'}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setTimelineMode('resolution')}
                >
                  Atenção / Resolução
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={timelineMode === 'artifacts' ? 'secondary' : 'ghost'}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setTimelineMode('artifacts')}
                >
                  Artefatos
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {metrics.timeline.points.length === 0 || metrics.summary.totalExecutions === 0 ? (
                <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
                  Nenhuma execução registrada na janela de tempo selecionada.
                </div>
              ) : timelineMode === 'status' ? (
                <ChartContainer
                  config={timelineStatusChartConfig}
                  className="aspect-auto h-64 w-full"
                >
                  <BarChart
                    data={metrics.timeline.points}
                    margin={{ left: 4, right: 8, top: 8 }}
                  >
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
                      dataKey="successCount"
                      stackId="status"
                      fill="var(--color-successCount)"
                    />
                    <Bar
                      dataKey="alertCount"
                      stackId="status"
                      fill="var(--color-alertCount)"
                    />
                    <Bar
                      dataKey="failedCount"
                      stackId="status"
                      fill="var(--color-failedCount)"
                    />
                    <Bar
                      dataKey="otherCount"
                      stackId="status"
                      fill="var(--color-otherCount)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              ) : timelineMode === 'resolution' ? (
                <ChartContainer
                  config={timelineResolutionChartConfig}
                  className="aspect-auto h-64 w-full"
                >
                  <BarChart
                    data={metrics.timeline.points}
                    margin={{ left: 4, right: 8, top: 8 }}
                  >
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
                      dataKey="resolvedCount"
                      stackId="res"
                      fill="var(--color-resolvedCount)"
                    />
                    <Bar
                      dataKey="openCount"
                      stackId="res"
                      fill="var(--color-openCount)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              ) : (
                <ChartContainer
                  config={timelineArtifactsChartConfig}
                  className="aspect-auto h-64 w-full"
                >
                  <BarChart
                    data={metrics.timeline.points}
                    margin={{ left: 4, right: 8, top: 8 }}
                  >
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
                      dataKey="artifactsCount"
                      fill="var(--color-artifactsCount)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="executionsWithArtifacts"
                      fill="var(--color-executionsWithArtifacts)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          {/* Ranking Visual Lado a Lado: Modelos Mais Usados & Automações Mais Executadas */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Top Modelos de IA */}
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Bot className="size-4 text-indigo-600 dark:text-indigo-400" />
                    Modelos de IA Mais Usados
                  </CardTitle>
                  <CardDescription>
                    Participação por modelo nas execuções com inteligência artificial
                  </CardDescription>
                </div>
                {metrics.summary.aiExecutionsCount > 0 && (
                  <Badge variant="secondary" className="text-xs">
                    {metrics.summary.aiExecutionsCount.toLocaleString('pt-BR')} exec. c/ IA
                  </Badge>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {topModelsChartData.length === 0 ? (
                  <div className="flex h-52 items-center justify-center text-sm text-muted-foreground">
                    Nenhum modelo de IA acionado neste filtro.
                  </div>
                ) : (
                  <ChartContainer
                    config={topModelsChartConfig}
                    className="aspect-auto h-60 w-full"
                  >
                    <BarChart
                      data={topModelsChartData}
                      layout="vertical"
                      margin={{ left: 4, right: 16, top: 4, bottom: 4 }}
                    >
                      <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortModel"
                        tickLine={false}
                        axisLine={false}
                        width={148}
                        tick={{ fontSize: 11 }}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            labelFormatter={(_, payload) => {
                              const item = payload?.[0]?.payload
                              if (!item) return ''
                              return `${item.model} (${item.providerName}) — ${item.aiSharePct}% de IA · ${item.successRatePct}% ok`
                            }}
                          />
                        }
                      />
                      <Bar
                        dataKey="executions"
                        fill="var(--color-executions)"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ChartContainer>
                )}

                {metrics.providers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                    {metrics.providers.map((p) => (
                      <div
                        key={p.key}
                        className="inline-flex items-center gap-1.5 rounded-md border bg-muted/30 px-2 py-1 text-xs"
                      >
                        {p.isScriptOnly ? (
                          <Terminal className="size-3.5 text-slate-600 dark:text-slate-400" />
                        ) : (
                          <ApiProviderIcon driver={p.driver || ''} className="size-3.5" />
                        )}
                        <span className="font-medium">{p.providerName}</span>
                        <span className="font-mono text-muted-foreground">
                          {p.executions} ({p.sharePct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Top Automações Mais Executadas */}
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Zap className="size-4 text-violet-600 dark:text-violet-400" />
                    Automações Mais Executadas
                  </CardTitle>
                  <CardDescription>
                    Top fluxos por volume e proporção entre sucesso, alerta e falha
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="text-xs">
                  {metrics.summary.executedAutomationsCount} fluxo(s) c/ atividade
                </Badge>
              </CardHeader>
              <CardContent>
                {topAutomationsChartData.length === 0 ? (
                  <div className="flex h-60 items-center justify-center text-sm text-muted-foreground">
                    Nenhuma automação executada no período selecionado.
                  </div>
                ) : (
                  <ChartContainer
                    config={topAutomationsChartConfig}
                    className="aspect-auto h-64 w-full"
                  >
                    <BarChart
                      data={topAutomationsChartData}
                      layout="vertical"
                      margin={{ left: 4, right: 16, top: 4, bottom: 4 }}
                    >
                      <CartesianGrid horizontal={false} strokeDasharray="3 3" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortName"
                        tickLine={false}
                        axisLine={false}
                        width={148}
                        tick={{ fontSize: 11 }}
                      />
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            labelFormatter={(_, payload) => {
                              const item = payload?.[0]?.payload
                              if (!item) return ''
                              return `${item.name} (${item.executions}x · ${item.artifactsCount} artef.)`
                            }}
                          />
                        }
                      />
                      <ChartLegend content={<ChartLegendContent />} />
                      <Bar
                        dataKey="successCount"
                        stackId="auto"
                        fill="var(--color-successCount)"
                      />
                      <Bar
                        dataKey="alertCount"
                        stackId="auto"
                        fill="var(--color-alertCount)"
                      />
                      <Bar
                        dataKey="failedCount"
                        stackId="auto"
                        fill="var(--color-failedCount)"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Horários do Dia & Dias da Semana em que os Fluxos Atuam */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Clock className="size-4 text-sky-600 dark:text-sky-400" />
                    Horários em que os Fluxos Atuam
                  </CardTitle>
                  <CardDescription>
                    Distribuição nas 24h entre disparos automáticos e interativos ({metrics.scope.timezone})
                  </CardDescription>
                </div>
                {metrics.summary.peakHour && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    Pico: {metrics.summary.peakHour.label} ({metrics.summary.peakHour.executions})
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
                            return `Faixa ${item.label} (${item.executions} total · ${item.artifactsCount} artefato(s))`
                          }}
                        />
                      }
                    />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="automatedCount"
                      stackId="hour"
                      fill="var(--color-automatedCount)"
                    />
                    <Bar
                      dataKey="manualCount"
                      stackId="hour"
                      fill="var(--color-manualCount)"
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
                    <CalendarDays className="size-4 text-teal-600 dark:text-teal-400" />
                    Atuação por Dia da Semana
                  </CardTitle>
                  <CardDescription>
                    {metrics.summary.businessHoursExecutionsPct}% em horário comercial (08h–19h) ·{' '}
                    {metrics.summary.weekendExecutionsPct}% no fim de semana
                  </CardDescription>
                </div>
                {metrics.summary.peakWeekday && (
                  <Badge variant="secondary" className="text-xs">
                    Mais ativo: {metrics.summary.peakWeekday.label} (
                    {metrics.summary.peakWeekday.executions})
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
                            return `${item.fullLabel} (${item.automatedCount} autom. · ${item.manualCount} manual · ${item.artifactsCount} artef.)`
                          }}
                        />
                      }
                    />
                    <Bar dataKey="executions" radius={[4, 4, 0, 0]}>
                      {metrics.byWeekday.map((entry) => (
                        <Cell
                          key={entry.day}
                          fill={entry.isWeekend ? '#f59e0b' : 'var(--color-executions)'}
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
                  Mapa de Calor de Execuções — Dia da Semana × Horário
                </CardTitle>
                <CardDescription>
                  Concentração por dia e hora ({metrics.scope.timezone}).
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span>Menor</span>
                <span className="size-3 rounded-[3px] border border-border/40 bg-muted/50" />
                <span className="size-3 rounded-[3px] border border-teal-500/30 bg-teal-500/20" />
                <span className="size-3 rounded-[3px] border border-teal-500/50 bg-teal-500/45" />
                <span className="size-3 rounded-[3px] border border-teal-500 bg-teal-600/80" />
                <span className="size-3 rounded-[3px] border border-teal-400 bg-teal-600" />
                <span>Maior</span>
              </div>
            </CardHeader>
            <CardContent>
              <div
                className="overflow-x-auto pb-1"
                tabIndex={0}
                role="region"
                aria-label="Mapa de calor de execuções por dia da semana e horário"
              >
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
                          dayMeta.isWeekend
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-muted-foreground'
                        }`}
                      >
                        {dayMeta.shortLabel}
                      </span>
                      {Array.from({ length: 24 }, (_, hour) => {
                        const count = punchcardGrid[dayMeta.day]?.[hour] ?? 0
                        const cellClass = getPunchcardLevelClass(
                          count,
                          metrics.punchcard.maxCellExecutions,
                        )
                        const hourStr = `${String(hour).padStart(2, '0')}h`
                        return (
                          <Tooltip key={hour}>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  aria-label={`${dayMeta.fullLabel} às ${hourStr}: ${count} execução(ões)`}
                                  className={`flex h-6 items-center justify-center rounded-[4px] border text-[10px] tabular-nums transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring outline-none ${cellClass}`}
                                >
                                  {count > 0 ? count : ''}
                                </button>
                              }
                            />
                            <TooltipContent>
                              <span>
                                <strong>{dayMeta.fullLabel}</strong> às <strong>{hourStr}</strong>:{' '}
                                {count} {count === 1 ? 'execução' : 'execuções'}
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

          {/* Calendário de Atividade Diária em Ladrilhos */}
          {metrics.activityCalendar && metrics.activityCalendar.days.length > 0 && (
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
                <div className="space-y-0.5">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarRange className="size-4 text-emerald-600 dark:text-emerald-400" />
                    Calendário de Atividade — Operação Dia a Dia
                  </CardTitle>
                  <CardDescription>
                    Constância diária de execuções no Trigger Ops (
                    {metrics.activityCalendar.cappedToYear
                      ? 'exibindo os últimos 365 dias'
                      : `${metrics.activityCalendar.totalDays} dias no período`}
                    )
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-xs">
                    {metrics.activityCalendar.activeDays} de {metrics.activityCalendar.totalDays}{' '}
                    dias com execuções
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
                  aria-label="Calendário diário de execuções em ladrilhos"
                >
                  {(() => {
                    const isCompact = metrics.activityCalendar.totalDays > 140
                    const tileClass = isCompact ? 'size-3.5' : 'size-4'
                    const rowHeightClass = isCompact ? 'h-3.5' : 'h-4'

                    return (
                      <div className="inline-flex items-start gap-2">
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
                                  slot.executions,
                                  metrics.activityCalendar.maxDailyExecutions,
                                )
                                const dateLabel = formatCalendarDayPt(slot.date, slot.weekday)

                                return (
                                  <Tooltip key={slot.date}>
                                    <TooltipTrigger
                                      render={
                                        <button
                                          type="button"
                                          aria-label={`${dateLabel}: ${slot.executions} execução(ões)`}
                                          className={`block rounded-[3px] border transition-transform hover:scale-125 focus-visible:ring-2 focus-visible:ring-ring outline-none ${tileClass} ${colorClass}`}
                                        />
                                      }
                                    />
                                    <TooltipContent>
                                      <div className="space-y-0.5">
                                        <div className="font-medium">{dateLabel}</div>
                                        {slot.executions === 0 ? (
                                          <div className="text-[11px] opacity-80">
                                            Nenhuma execução registrada
                                          </div>
                                        ) : (
                                          <div className="text-[11px] opacity-90">
                                            <strong>
                                              {slot.executions}{' '}
                                              {slot.executions === 1 ? 'execução' : 'execuções'}
                                            </strong>{' '}
                                            · {slot.automationsCount} fluxo(s) ·{' '}
                                            {slot.artifactsCount} artefato(s)
                                            {slot.openCount > 0
                                              ? ` · ${slot.openCount} em aberto`
                                              : ''}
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

          {/* Abas de Detalhamento Tabular Completo */}
          <Tabs
            value={detailTab}
            onValueChange={(val) => setDetailTab(String(val))}
            className="space-y-4"
          >
            <TabsList>
              <TabsTrigger value="automations" className="gap-1.5">
                <FileCode2 className="size-4 text-violet-600 dark:text-violet-400" />
                Por Automação
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {metrics.automations.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="models" className="gap-1.5">
                <Bot className="size-4 text-indigo-600 dark:text-indigo-400" />
                Modelos &amp; Provedores
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {metrics.models.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="artifacts" className="gap-1.5">
                <FileText className="size-4 text-fuchsia-600 dark:text-fuchsia-400" />
                Artefatos &amp; Gatilhos
                <Badge variant="secondary" className="ml-0.5 px-1.5 py-0 text-[10px]">
                  {metrics.summary.totalArtifactsCount}
                </Badge>
              </TabsTrigger>
            </TabsList>

            {/* ABA 1: DETALHAMENTO COMPLETO POR AUTOMAÇÃO */}
            <TabsContent value="automations">
              <Card>
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">
                        Desempenho por Automação
                      </CardTitle>
                      <CardDescription>
                        Execuções, resultados, pendências e artefatos de cada automação cadastrada.
                      </CardDescription>
                    </div>
                    <div className="relative w-full sm:w-72">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                      <Input
                        value={autoSearch}
                        onChange={(e) => setAutoSearch(e.target.value)}
                        placeholder="Buscar automação, categoria ou modelo..."
                        className="pl-8"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={autoQuickFilter === 'all' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setAutoQuickFilter('all')}
                    >
                      Todas ({metrics.automations.length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={autoQuickFilter === 'executed' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setAutoQuickFilter('executed')}
                    >
                      Executadas ({metrics.automations.filter((a) => a.executions > 0).length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={autoQuickFilter === 'unused' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setAutoQuickFilter('unused')}
                    >
                      Sem uso no período (
                      {metrics.automations.filter((a) => !a.isPlayground && a.executions === 0).length}
                      )
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={autoQuickFilter === 'open_attention' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setAutoQuickFilter('open_attention')}
                    >
                      Com pendências em aberto (
                      {metrics.automations.filter((a) => a.openCount > 0).length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={autoQuickFilter === 'with_artifacts' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setAutoQuickFilter('with_artifacts')}
                    >
                      Geraram artefatos (
                      {metrics.automations.filter((a) => a.artifactsCount > 0).length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={autoQuickFilter === 'with_failures' ? 'secondary' : 'outline'}
                      className="h-7 text-xs"
                      onClick={() => setAutoQuickFilter('with_failures')}
                    >
                      Com alertas/falhas (
                      {metrics.automations.filter((a) => a.failedCount + a.alertCount > 0).length})
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    className="max-h-[520px] overflow-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="Tabela comparativa de métricas por automação"
                  >
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-card">
                        <TableRow>
                          <TableHead>Automação</TableHead>
                          <TableHead className="text-right">Execuções</TableHead>
                          <TableHead className="text-right">Sucesso / Alerta / Falha</TableHead>
                          <TableHead className="text-right">Em Aberto / Resolv.</TableHead>
                          <TableHead className="text-right">Artefatos</TableHead>
                          <TableHead className="text-right">Duração Média</TableHead>
                          <TableHead>Última Execução</TableHead>
                          <TableHead className="text-right">Foco</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedAutomations.items.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={8}
                              className="py-8 text-center text-sm text-muted-foreground"
                            >
                              Nenhuma automação corresponde ao filtro selecionado.
                            </TableCell>
                          </TableRow>
                        ) : (
                          pagedAutomations.items.map((auto) => {
                            const isFocused =
                              (auto.isPlayground && sourceScope === 'playground') ||
                              (!auto.isPlayground && sourceScope === auto.id)
                            return (
                              <TableRow key={auto.id}>
                                <TableCell>
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                      {auto.isPlayground ? (
                                        <FlaskConical className="size-4 shrink-0 text-pink-600 dark:text-pink-400" />
                                      ) : (
                                        <FileCode2 className="size-4 shrink-0 text-violet-600 dark:text-violet-400" />
                                      )}
                                      <span>{auto.name}</span>
                                      {!auto.isPlayground && !auto.isEnabled && !auto.isDeleted && (
                                        <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                          Pausada
                                        </Badge>
                                      )}
                                      {auto.isDeleted && (
                                        <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                          Removida
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">
                                        {auto.category}
                                      </Badge>
                                      <span>{getExecutionModeLabel(auto.executionMode)}</span>
                                      {auto.cronEnabled && (
                                        <Badge variant="outline" className="gap-0.5 px-1 py-0 text-[10px]">
                                          <Clock className="size-2.5" /> Cron
                                        </Badge>
                                      )}
                                      {auto.webhookEnabled && (
                                        <Badge variant="outline" className="gap-0.5 px-1 py-0 text-[10px]">
                                          <Webhook className="size-2.5" /> Webhook
                                        </Badge>
                                      )}
                                    </div>
                                  </div>
                                </TableCell>

                                <TableCell className="text-right tabular-nums">
                                  <div className="font-mono text-sm font-semibold">
                                    {auto.executions.toLocaleString('pt-BR')}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {auto.executions > 0 ? `${auto.sharePct}% do total` : 'ociosa'}
                                    {auto.skippedCount > 0 ? ` (+${auto.skippedCount} filtr.)` : ''}
                                  </div>
                                </TableCell>

                                <TableCell className="text-right font-mono text-xs tabular-nums">
                                  {auto.executions === 0 ? (
                                    <span className="text-muted-foreground">—</span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <div>
                                        <span className="text-emerald-600 dark:text-emerald-400">
                                          {auto.successCount}
                                        </span>
                                        {' / '}
                                        <span className="text-amber-600 dark:text-amber-400">
                                          {auto.alertCount}
                                        </span>
                                        {' / '}
                                        <span className="text-rose-600 dark:text-rose-400">
                                          {auto.failedCount}
                                        </span>
                                      </div>
                                      <div className="text-[10px] font-sans text-muted-foreground">
                                        {auto.successRatePct}% sucesso
                                      </div>
                                    </div>
                                  )}
                                </TableCell>

                                <TableCell className="text-right tabular-nums">
                                  {auto.executions === 0 ? (
                                    <span className="text-xs text-muted-foreground">—</span>
                                  ) : (
                                    <div className="space-y-0.5 text-xs">
                                      <div className="flex items-center justify-end gap-1.5 font-mono">
                                        <span
                                          className={
                                            auto.openCriticalCount > 0
                                              ? 'font-semibold text-rose-600 dark:text-rose-400'
                                              : auto.openCount > 0
                                                ? 'font-medium text-amber-600 dark:text-amber-400'
                                                : 'text-muted-foreground'
                                          }
                                        >
                                          {auto.openCount} ab.
                                        </span>
                                        <span className="text-muted-foreground">/</span>
                                        <span className="text-emerald-600 dark:text-emerald-400">
                                          {auto.resolvedCount} res.
                                        </span>
                                      </div>
                                      {auto.openCriticalCount > 0 && (
                                        <div className="text-[10px] text-rose-600 dark:text-rose-400">
                                          {auto.openCriticalCount} alerta/falha pend.
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </TableCell>

                                <TableCell className="text-right tabular-nums">
                                  {auto.artifactsCount > 0 ? (
                                    <div className="space-y-0.5 text-xs">
                                      <div className="font-mono font-medium text-fuchsia-700 dark:text-fuchsia-400">
                                        {auto.artifactsCount.toLocaleString('pt-BR')} arq.
                                      </div>
                                      <div className="text-[10px] text-muted-foreground">
                                        em {auto.executionsWithArtifactsCount} exec.
                                      </div>
                                    </div>
                                  ) : auto.artifactsEnabled ? (
                                    <span className="text-[11px] text-amber-600 dark:text-amber-400">
                                      0 (ativo)
                                    </span>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">0</span>
                                  )}
                                </TableCell>

                                <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                  {formatDurationHuman(auto.avgDurationMs)}
                                </TableCell>

                                <TableCell className="text-xs text-muted-foreground">
                                  {formatDateTime(auto.lastExecutionAt)}
                                </TableCell>

                                <TableCell className="text-right">
                                  {!auto.isDeleted && auto.id !== '__REMOVED_AUTOMATION__' && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={isFocused ? 'secondary' : 'outline'}
                                      className="h-7 px-2 text-xs"
                                      onClick={() => {
                                        if (isFocused) {
                                          onSourceScopeChange('all')
                                        } else {
                                          onSourceScopeChange(
                                            auto.isPlayground ? 'playground' : auto.id,
                                          )
                                        }
                                      }}
                                    >
                                      {isFocused ? 'Focado' : 'Filtrar'}
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            )
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <TablePaginationBar
                    total={pagedAutomations.total}
                    page={pagedAutomations.page}
                    perPage={pagedAutomations.perPage}
                    totalPages={pagedAutomations.totalPages}
                    onPageChange={setAutosPage}
                    onPerPageChange={setAutosPerPage}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA 2: MODELOS & PROVEDORES DE IA */}
            <TabsContent value="models">
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Modelos de IA &amp; Provedores
                    </CardTitle>
                    <CardDescription>
                      Uso, taxa de sucesso, artefatos, duração e tokens por modelo.
                    </CardDescription>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                    <Input
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="Filtrar modelo ou provedor..."
                      className="pl-8"
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  <div
                    className="max-h-[480px] overflow-auto"
                    tabIndex={0}
                    role="region"
                    aria-label="Tabela de métricas por modelo de IA"
                  >
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-card">
                        <TableRow>
                          <TableHead>Modelo</TableHead>
                          <TableHead>Provedor</TableHead>
                          <TableHead className="text-right">Execuções</TableHead>
                          <TableHead className="text-right">Taxa Sucesso</TableHead>
                          <TableHead className="text-right">Automações</TableHead>
                          <TableHead className="text-right">Artefatos</TableHead>
                          <TableHead className="text-right">Duração Média</TableHead>
                          <TableHead className="text-right">Tokens</TableHead>
                          <TableHead>Último Uso</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pagedModels.items.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={9}
                              className="py-8 text-center text-sm text-muted-foreground"
                            >
                              {metrics.models.length === 0
                                ? 'Nenhuma execução com modelo de IA registrada neste período.'
                                : 'Nenhum modelo corresponde à busca informada.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          pagedModels.items.map((m) => (
                            <TableRow key={m.key}>
                              <TableCell className="font-mono text-xs font-medium">
                                <div className="flex items-center gap-2">
                                  <ApiProviderIcon
                                    driver={m.driver || ''}
                                    className="size-4"
                                    wrapperClassName="size-6"
                                  />
                                  <span>{m.model}</span>
                                </div>
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {m.providerName}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                <div className="font-mono text-xs font-semibold">
                                  {m.executions.toLocaleString('pt-BR')}
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {m.aiSharePct}% de IA
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                <div>{m.successRatePct}%</div>
                                <div className="text-[10px] text-muted-foreground">
                                  {m.successCount} ok · {m.alertCount} al. · {m.failedCount} err.
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {m.automationsCount}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {m.artifactsCount > 0 ? (
                                  <span className="text-fuchsia-700 dark:text-fuchsia-400">
                                    {m.artifactsCount} ({m.executionsWithArtifactsCount} exec.)
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">0</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                {formatDurationHuman(m.avgDurationMs)}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {m.totalTokens > 0 ? (
                                  <div>
                                    <div>{formatCompactNumber(m.totalTokens)}</div>
                                    <div className="text-[10px] text-muted-foreground">
                                      in {formatCompactNumber(m.inputTokens)} / out{' '}
                                      {formatCompactNumber(m.outputTokens)}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {formatDateTime(m.lastUsedAt)}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <TablePaginationBar
                    total={pagedModels.total}
                    page={pagedModels.page}
                    perPage={pagedModels.perPage}
                    totalPages={pagedModels.totalPages}
                    onPageChange={setModelsPage}
                    onPerPageChange={setModelsPerPage}
                  />
                </CardContent>
              </Card>
            </TabsContent>

            {/* ABA 3: ARTEFATOS & GATILHOS */}
            <TabsContent value="artifacts">
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <FileText className="size-4 text-fuchsia-600 dark:text-fuchsia-400" />
                      Automações Geradoras de Artefatos
                    </CardTitle>
                    <CardDescription>
                      {metrics.summary.automationsWithArtifactsCount} automação(ões) geraram um total de{' '}
                      {metrics.summary.totalArtifactsCount.toLocaleString('pt-BR')} artefato(s) no período
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div
                      className="max-h-[360px] overflow-auto"
                      tabIndex={0}
                      role="region"
                      aria-label="Automações geradoras de artefatos"
                    >
                      <Table>
                        <TableHeader className="sticky top-0 z-10 bg-card">
                          <TableRow>
                            <TableHead>Fluxo</TableHead>
                            <TableHead className="text-right">Artefatos</TableHead>
                            <TableHead className="text-right">Exec. c/ Artefatos</TableHead>
                            <TableHead className="text-right">Taxa Geração</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {artifactProducingAutomations.length === 0 ? (
                            <TableRow>
                              <TableCell
                                colSpan={4}
                                className="py-8 text-center text-sm text-muted-foreground"
                              >
                                Nenhuma automação gerou ou habilitou artefatos neste escopo.
                              </TableCell>
                            </TableRow>
                          ) : (
                            artifactProducingAutomations.map((a) => (
                              <TableRow key={a.id}>
                                <TableCell className="text-xs font-medium">
                                  <div className="flex items-center gap-1.5">
                                    <span>{a.name}</span>
                                    {a.artifactsEnabled && a.artifactsCount === 0 && (
                                      <Badge variant="outline" className="px-1 py-0 text-[10px] text-amber-600">
                                        Sem saída
                                      </Badge>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                                  {a.artifactsCount.toLocaleString('pt-BR')}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                  {a.executionsWithArtifactsCount} / {a.executions}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs tabular-nums">
                                  {a.artifactGenerationRatePct}%
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>

                    {metrics.artifactExtensions.length > 0 && (
                      <div className="space-y-2 border-t pt-3">
                        <p className="text-xs font-medium text-muted-foreground">
                          Formatos de artefatos produzidos
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {metrics.artifactExtensions.map((ext) => (
                            <div
                              key={ext.extension}
                              className="inline-flex items-center gap-1.5 rounded-md border bg-muted/30 px-2.5 py-1 text-xs"
                            >
                              <span className="font-mono font-semibold text-fuchsia-700 dark:text-fuchsia-400">
                                {ext.extension}
                              </span>
                              <span className="font-mono">
                                {ext.artifactsCount} ({ext.sharePct}%)
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                · {formatBytes(ext.totalBytes)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Layers className="size-4 text-sky-600 dark:text-sky-400" />
                      Desempenho por Tipo de Gatilho
                    </CardTitle>
                    <CardDescription>
                      Comparativo entre agendamentos Cron, Webhooks, API, disparos manuais e Playground
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div
                      className="overflow-auto"
                      tabIndex={0}
                      role="region"
                      aria-label="Métricas por tipo de gatilho"
                    >
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Gatilho</TableHead>
                            <TableHead className="text-right">Execuções</TableHead>
                            <TableHead className="text-right">Sucesso / Al. / Falha</TableHead>
                            <TableHead className="text-right">Em Aberto</TableHead>
                            <TableHead className="text-right">Artefatos</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {metrics.triggers.map((t) => (
                            <TableRow key={t.triggerType}>
                              <TableCell className="text-xs font-medium">
                                <div className="flex items-center gap-1.5">
                                  <span>{t.label}</span>
                                  <Badge
                                    variant="secondary"
                                    className="px-1.5 py-0 text-[10px] font-normal"
                                  >
                                    {t.isAutomated ? 'Automático' : 'Humano'}
                                  </Badge>
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                                {t.executions.toLocaleString('pt-BR')}{' '}
                                <span className="font-normal text-muted-foreground">
                                  ({t.sharePct}%)
                                </span>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  {t.successCount}
                                </span>
                                {' / '}
                                <span className="text-amber-600 dark:text-amber-400">
                                  {t.alertCount}
                                </span>
                                {' / '}
                                <span className="text-rose-600 dark:text-rose-400">
                                  {t.failedCount}
                                </span>
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {t.openCount > 0 ? (
                                  <span className="font-medium text-amber-600 dark:text-amber-400">
                                    {t.openCount}
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">0</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums">
                                {t.artifactsCount}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  )
}
