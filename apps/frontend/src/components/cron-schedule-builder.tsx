import { useEffect, useMemo, useState } from 'react'
import { Clock, Plus, SlidersHorizontal, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

interface CronScheduleBuilderProps {
  value: string
  timezone: string
  onChange: (cronExpression: string) => void
  onTimezoneChange: (timezone: string) => void
  disabled?: boolean
}

const WEEKDAYS = [
  { num: 0, short: 'Dom', full: 'Domingo' },
  { num: 1, short: 'Seg', full: 'Segunda' },
  { num: 2, short: 'Ter', full: 'Terça' },
  { num: 3, short: 'Qua', full: 'Quarta' },
  { num: 4, short: 'Qui', full: 'Quinta' },
  { num: 5, short: 'Sex', full: 'Sexta' },
  { num: 6, short: 'Sáb', full: 'Sábado' },
]

const INTERVAL_OPTIONS = [
  { value: 'm:5', label: 'A cada 5 minutos', unit: 'm' as const, step: 5 },
  { value: 'm:10', label: 'A cada 10 minutos', unit: 'm' as const, step: 10 },
  { value: 'm:15', label: 'A cada 15 minutos', unit: 'm' as const, step: 15 },
  { value: 'm:20', label: 'A cada 20 minutos', unit: 'm' as const, step: 20 },
  { value: 'm:30', label: 'A cada 30 minutos', unit: 'm' as const, step: 30 },
  { value: 'h:1', label: 'A cada 60 minutos (1 hora)', unit: 'h' as const, step: 1 },
  { value: 'h:2', label: 'A cada 2 horas', unit: 'h' as const, step: 2 },
  { value: 'h:3', label: 'A cada 3 horas', unit: 'h' as const, step: 3 },
  { value: 'h:4', label: 'A cada 4 horas', unit: 'h' as const, step: 4 },
  { value: 'h:6', label: 'A cada 6 horas', unit: 'h' as const, step: 6 },
  { value: 'h:8', label: 'A cada 8 horas', unit: 'h' as const, step: 8 },
  { value: 'h:12', label: 'A cada 12 horas', unit: 'h' as const, step: 12 },
]

const TIMEZONE_OPTIONS = [
  { value: 'America/Sao_Paulo', label: 'Brasília (America/Sao_Paulo)' },
  { value: 'America/Manaus', label: 'Manaus (America/Manaus)' },
  { value: 'America/Fortaleza', label: 'Fortaleza (America/Fortaleza)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'America/New_York', label: 'Nova York (America/New_York)' },
  { value: 'Europe/Lisbon', label: 'Lisboa (Europe/Lisbon)' },
]

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function daysToCronField(days: number[]): string {
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b)
  if (sorted.length === 0 || sorted.length === 7) return '*'
  if (sorted.join(',') === '1,2,3,4,5') return '1-5'
  if (sorted.join(',') === '0,6') return '0,6'
  return sorted.join(',')
}

function cronFieldToDays(field: string): number[] {
  if (!field || field === '*') return [0, 1, 2, 3, 4, 5, 6]
  const result = new Set<number>()
  for (const part of field.split(',')) {
    if (part.includes('-')) {
      const [s, e] = part.split('-').map((n) => parseInt(n, 10))
      if (!Number.isNaN(s) && !Number.isNaN(e)) {
        for (let d = s; d <= e; d++) result.add(d % 7)
      }
    } else {
      const n = parseInt(part, 10)
      if (!Number.isNaN(n)) result.add(n % 7)
    }
  }
  return result.size > 0 ? Array.from(result).sort((a, b) => a - b) : [0, 1, 2, 3, 4, 5, 6]
}

function formatDaysHuman(days: number[]): string {
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b)
  if (sorted.length === 0 || sorted.length === 7) return 'Todos os dias'
  if (sorted.join(',') === '1,2,3,4,5') return 'Dias úteis (Seg a Sex)'
  if (sorted.join(',') === '0,6') return 'Finais de semana (Sáb e Dom)'
  return sorted.map((d) => WEEKDAYS.find((w) => w.num === d)?.short || String(d)).join(', ')
}

function buildFixedCron(days: number[], times: string[]): string {
  const dayField = daysToCronField(days)
  const valid = times
    .map((t) => {
      const [hh, mm] = t.split(':').map((x) => parseInt(x, 10))
      if (Number.isNaN(hh) || Number.isNaN(mm)) return null
      return { h: hh, m: mm }
    })
    .filter((x): x is { h: number; m: number } => Boolean(x))

  if (valid.length === 0) return `0 8 * * ${dayField}`

  // Agrupa horários com o mesmo minuto em uma única expressão Cron
  const byMinute = new Map<number, number[]>()
  for (const item of valid) {
    const list = byMinute.get(item.m) || []
    if (!list.includes(item.h)) list.push(item.h)
    byMinute.set(item.m, list)
  }

  const exprs: string[] = []
  for (const [m, hours] of byMinute.entries()) {
    const sortedHours = hours.sort((a, b) => a - b)
    exprs.push(`${m} ${sortedHours.join(',')} * * ${dayField}`)
  }
  return exprs.join('; ')
}

function buildIntervalCron(days: number[], intervalKey: string, startTime: string): string {
  const dayField = daysToCronField(days)
  const opt = INTERVAL_OPTIONS.find((o) => o.value === intervalKey) || INTERVAL_OPTIONS[5]
  const [rawH, rawM] = startTime.split(':').map((x) => parseInt(x, 10))
  const startH = Number.isNaN(rawH) ? 0 : rawH
  const startM = Number.isNaN(rawM) ? 0 : rawM

  if (opt.unit === 'm') {
    const minField = startM === 0 ? `*/${opt.step}` : `${startM % opt.step}/` + opt.step
    const hourField = startH === 0 ? '*' : `${startH}-23`
    return `${minField} ${hourField} * * ${dayField}`
  }

  // Intervalo em horas (ex: a cada 1h, 2h, 6h começando em startH:startM)
  const hourField =
    startH === 0
      ? opt.step === 1
        ? '*'
        : `*/${opt.step}`
      : `${startH}-23/${opt.step}`
  return `${startM} ${hourField} * * ${dayField}`
}

interface ParsedCron {
  mode: 'fixed' | 'interval'
  days: number[]
  times: string[]
  intervalKey: string
  startTime: string
}

function parseCronExpression(raw: string): ParsedCron {
  const fallback: ParsedCron = {
    mode: 'fixed',
    days: [1, 2, 3, 4, 5],
    times: ['08:00'],
    intervalKey: 'h:1',
    startTime: '08:00',
  }
  const trimmed = raw.trim()
  if (!trimmed) return fallback

  const subExprs = trimmed.split(';').map((s) => s.trim()).filter(Boolean)
  if (subExprs.length === 1) {
    const parts = subExprs[0].split(/\s+/)
    if (parts.length === 5) {
      const [minF, hourF, , , dayF] = parts
      const days = cronFieldToDays(dayF)

      // Detecta intervalo em minutos (ex: */15 * * * * ou 0/15 8-23 * * *)
      if (minF.includes('/')) {
        const [startMinStr, stepStr] = minF.split('/')
        const step = parseInt(stepStr, 10)
        const startMin = startMinStr === '*' ? 0 : parseInt(startMinStr, 10) || 0
        const startHour = hourF.includes('-') ? parseInt(hourF.split('-')[0], 10) || 0 : 0
        const matched = INTERVAL_OPTIONS.find((o) => o.unit === 'm' && o.step === step)
        if (matched) {
          return {
            mode: 'interval',
            days,
            times: ['08:00'],
            intervalKey: matched.value,
            startTime: `${pad2(startHour)}:${pad2(startMin)}`,
          }
        }
      }

      // Detecta intervalo em horas (ex: 0 * * * *, 0 */2 * * *, 0 8-23/1 * * *)
      if (hourF === '*' || hourF.includes('/')) {
        const startMin = parseInt(minF, 10) || 0
        let step = 1
        let startHour = 0
        if (hourF.includes('/')) {
          const [rangePart, stepStr] = hourF.split('/')
          step = parseInt(stepStr, 10) || 1
          if (rangePart.includes('-')) {
            startHour = parseInt(rangePart.split('-')[0], 10) || 0
          }
        }
        const matched = INTERVAL_OPTIONS.find((o) => o.unit === 'h' && o.step === step)
        if (matched) {
          return {
            mode: 'interval',
            days,
            times: ['08:00'],
            intervalKey: matched.value,
            startTime: `${pad2(startHour)}:${pad2(startMin)}`,
          }
        }
      }
    }
  }

  // Modo horários fixos (1 ou mais expressões separadas por ;)
  const collectedTimes: string[] = []
  let parsedDays = [1, 2, 3, 4, 5]
  for (const expr of subExprs) {
    const parts = expr.split(/\s+/)
    if (parts.length !== 5) continue
    const [minF, hourF, , , dayF] = parts
    parsedDays = cronFieldToDays(dayF)
    const min = parseInt(minF, 10)
    if (Number.isNaN(min)) continue
    for (const hStr of hourF.split(',')) {
      const h = parseInt(hStr, 10)
      if (!Number.isNaN(h)) {
        collectedTimes.push(`${pad2(h)}:${pad2(min)}`)
      }
    }
  }

  if (collectedTimes.length > 0) {
    return {
      mode: 'fixed',
      days: parsedDays,
      times: Array.from(new Set(collectedTimes)).sort(),
      intervalKey: 'h:1',
      startTime: '08:00',
    }
  }

  return fallback
}

export function CronScheduleBuilder({
  value,
  timezone,
  onChange,
  onTimezoneChange,
  disabled = false,
}: CronScheduleBuilderProps) {
  const initial = useMemo(() => parseCronExpression(value), [])
  const [mode, setMode] = useState<'fixed' | 'interval'>(initial.mode)
  const [days, setDays] = useState<number[]>(initial.days)
  const [times, setTimes] = useState<string[]>(initial.times)
  const [intervalKey, setIntervalKey] = useState<string>(initial.intervalKey)
  const [startTime, setStartTime] = useState<string>(initial.startTime)
  const [advancedMode, setAdvancedMode] = useState(false)

  // Sincroniza quando o valor inicial muda ao trocar de automação no modal
  useEffect(() => {
    const parsed = parseCronExpression(value)
    setMode(parsed.mode)
    setDays(parsed.days)
    setTimes(parsed.times)
    setIntervalKey(parsed.intervalKey)
    setStartTime(parsed.startTime)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value === ''])

  const emitNext = (
    nextMode: 'fixed' | 'interval',
    nextDays: number[],
    nextTimes: string[],
    nextInterval: string,
    nextStart: string,
  ) => {
    const expr =
      nextMode === 'fixed'
        ? buildFixedCron(nextDays, nextTimes)
        : buildIntervalCron(nextDays, nextInterval, nextStart)
    onChange(expr)
  }

  const handleModeChange = (nextMode: 'fixed' | 'interval') => {
    setMode(nextMode)
    emitNext(nextMode, days, times, intervalKey, startTime)
  }

  const toggleDay = (dayNum: number) => {
    const next = days.includes(dayNum)
      ? days.filter((d) => d !== dayNum)
      : [...days, dayNum].sort((a, b) => a - b)
    const safeDays = next.length === 0 ? [dayNum] : next
    setDays(safeDays)
    emitNext(mode, safeDays, times, intervalKey, startTime)
  }

  const applyDayPreset = (preset: number[]) => {
    setDays(preset)
    emitNext(mode, preset, times, intervalKey, startTime)
  }

  const updateTime = (index: number, nextTime: string) => {
    const next = times.map((t, i) => (i === index ? nextTime : t))
    setTimes(next)
    emitNext(mode, days, next, intervalKey, startTime)
  }

  const addTime = () => {
    const next = [...times, '14:00']
    setTimes(next)
    emitNext(mode, days, next, intervalKey, startTime)
  }

  const removeTime = (index: number) => {
    if (times.length <= 1) return
    const next = times.filter((_, i) => i !== index)
    setTimes(next)
    emitNext(mode, days, next, intervalKey, startTime)
  }

  const summaryText = useMemo(() => {
    const daysLabel = formatDaysHuman(days)
    if (mode === 'fixed') {
      return `${daysLabel} às ${times.join(', ')}`
    }
    const opt = INTERVAL_OPTIONS.find((o) => o.value === intervalKey)
    return `${opt?.label || 'Periódico'} a partir das ${startTime} · ${daysLabel}`
  }, [mode, days, times, intervalKey, startTime])

  return (
    <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
      {/* Tipo de agenda */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border bg-background p-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleModeChange('fixed')}
            className={cn(
              'rounded px-3 py-1 text-xs font-medium transition-colors',
              mode === 'fixed'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Horários fixos
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleModeChange('interval')}
            className={cn(
              'rounded px-3 py-1 text-xs font-medium transition-colors',
              mode === 'interval'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Recorrência periódica
          </button>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs text-muted-foreground"
          onClick={() => setAdvancedMode((prev) => !prev)}
        >
          <SlidersHorizontal className="mr-1.5 size-3.5" />
          {advancedMode ? 'Ocultar cron manual' : 'Editar cron manual'}
        </Button>
      </div>

      {/* Dias da semana */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-xs">Dias da semana</Label>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              disabled={disabled}
              onClick={() => applyDayPreset([0, 1, 2, 3, 4, 5, 6])}
              className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              Todos
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => applyDayPreset([1, 2, 3, 4, 5])}
              className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              Seg–Sex
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => applyDayPreset([1])}
              className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              Segundas
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((day) => {
            const active = days.includes(day.num)
            return (
              <button
                key={day.num}
                type="button"
                disabled={disabled}
                onClick={() => toggleDay(day.num)}
                title={day.full}
                className={cn(
                  'h-8 min-w-[46px] rounded-md border px-2 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                {day.short}
              </button>
            )
          })}
        </div>
      </div>

      {/* Configuração específica do modo */}
      {mode === 'fixed' ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs">Horários de execução</Label>
            {!disabled && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={addTime}
              >
                <Plus className="mr-1 size-3" />
                Adicionar horário
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {times.map((t, idx) => (
              <div key={idx} className="flex items-center gap-1">
                <Input
                  type="time"
                  value={t}
                  disabled={disabled}
                  onChange={(e) => updateTime(idx, e.target.value)}
                  className="h-8 w-28 bg-background text-xs"
                />
                {times.length > 1 && !disabled && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => removeTime(idx)}
                    aria-label="Remover horário"
                  >
                    <X className="size-3.5 text-muted-foreground" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Frequência</Label>
            <Select
              value={intervalKey}
              onValueChange={(val) => {
                if (val) {
                  setIntervalKey(val)
                  emitNext(mode, days, times, val, startTime)
                }
              }}
              disabled={disabled}
            >
              <SelectTrigger className="w-full bg-background">
                <SelectValue>
                  {INTERVAL_OPTIONS.find((o) => o.value === intervalKey)?.label || intervalKey}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {INTERVAL_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cron-start-time" className="text-xs">
              Horário inicial (alinhamento no relógio)
            </Label>
            <Input
              id="cron-start-time"
              type="time"
              value={startTime}
              disabled={disabled}
              onChange={(e) => {
                setStartTime(e.target.value)
                emitNext(mode, days, times, intervalKey, e.target.value)
              }}
              className="h-8 bg-background text-xs"
            />
          </div>
        </div>
      )}

      {/* Fuso horário */}
      <div className="space-y-1.5">
        <Label className="text-xs">Fuso horário</Label>
        <Select
          value={timezone}
          onValueChange={(val) => {
            if (val) onTimezoneChange(val)
          }}
          disabled={disabled}
        >
          <SelectTrigger className="w-full bg-background">
            <SelectValue>
              {TIMEZONE_OPTIONS.find((t) => t.value === timezone)?.label || timezone}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {TIMEZONE_OPTIONS.map((tz) => (
              <SelectItem key={tz.value} value={tz.value}>
                {tz.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Modo avançado opcional */}
      {advancedMode && (
        <div className="space-y-1.5">
          <Label htmlFor="cron-raw-input" className="text-xs">
            Expressão Cron manual (separe múltiplas com <code>;</code>)
          </Label>
          <Input
            id="cron-raw-input"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            placeholder="0 8,14 * * 1-5"
            className="bg-background font-mono text-xs"
          />
        </div>
      )}

      {/* Resumo visual + expressão resultante */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-foreground">
          <Clock className="size-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>{summaryText}</span>
        </div>
        <Badge variant="secondary" className="font-mono text-[11px]">
          {value || buildFixedCron(days, times)}
        </Badge>
      </div>
    </div>
  )
}
