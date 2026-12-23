import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
} from 'react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileCode2,
  List,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { parseEnvTextToRows } from '@/lib/api'
import { cn } from '@/lib/utils'

interface ParsedEnvRow {
  id: string
  key: string
  value: string
}

let rowCounter = 0
function nextRowId(): string {
  rowCounter += 1
  return `env-row-${rowCounter}`
}

function toStatefulRows(rawText: string): ParsedEnvRow[] {
  const parsed = parseEnvTextToRows(rawText)
  if (parsed.length === 0) {
    return [{ id: nextRowId(), key: '', value: '' }]
  }
  return parsed.map((item) => ({
    id: nextRowId(),
    key: item.key,
    value: item.value,
  }))
}

function serializeRowsToEnvText(rows: ParsedEnvRow[]): string {
  return rows
    .filter((r) => r.key.trim() !== '')
    .map((r) => `${r.key.trim()}=${r.value.trim()}`)
    .join('\n')
}

function maskEnvTextValues(rawText: string): string {
  return String(rawText ?? '')
    .split(/\r?\n/)
    .map((rawLine) => {
      const trimmed = rawLine.trim()
      if (!trimmed || trimmed.startsWith('#') || !rawLine.includes('=')) {
        return rawLine
      }
      const idx = rawLine.indexOf('=')
      const keyPart = rawLine.slice(0, idx)
      const valPart = rawLine.slice(idx + 1).trim()
      return `${keyPart}=${valPart ? '••••••••••••' : ''}`
    })
    .join('\n')
}

function legacyCopyText(text: string): boolean {
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null
  const field = Object.assign(document.createElement('textarea'), { value: text })
  field.setAttribute('readonly', '')
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0'
  document.body.append(field)
  field.select()
  try {
    return document.execCommand('copy')
  } finally {
    field.remove()
    previousFocus?.focus({ preventScroll: true })
  }
}

async function writeClipboardText(text: string): Promise<boolean> {
  if (!text) return false
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return legacyCopyText(text)
  }
}

interface CustomEnvEditorProps {
  id?: string
  label: string
  required?: boolean
  placeholder?: string
  helpText?: string
  value: string
  onChange: (nextValue: string) => void
  disabled?: boolean
}

export function CustomEnvEditor({
  id,
  label,
  required = true,
  placeholder = 'API_BASE_URL=https://...\nAPI_SECRET=...',
  helpText,
  value,
  onChange,
  disabled = false,
}: CustomEnvEditorProps) {
  const baseId = useId()
  const editorId = id || `custom-env-${baseId}`
  const helpId = helpText ? `${editorId}-help` : undefined

  const [mode, setMode] = useState<'simple' | 'advanced'>('simple')
  const [rows, setRows] = useState<ParsedEnvRow[]>(() => toStatefulRows(value))
  const [rawText, setRawText] = useState<string>(() => value || '')
  const [revealedRows, setRevealedRows] = useState<Record<string, boolean>>({})
  const [advancedMasked, setAdvancedMasked] = useState(false)
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null)
  const [liveAnnouncement, setLiveAnnouncement] = useState('')

  const lastEmittedRef = useRef<string>(value || '')
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastLiveMsgRef = useRef<string>('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const pendingFocusRowIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value || ''
      setRawText(value || '')
      setRows(toStatefulRows(value || ''))
      setRevealedRows({})
      setMode('simple')
      setAdvancedMasked(false)
    }
  }, [value])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!pendingFocusRowIdRef.current) return
    const targetId = `${editorId}-key-${pendingFocusRowIdRef.current}`
    pendingFocusRowIdRef.current = null
    const input = document.getElementById(targetId)
    if (input instanceof HTMLInputElement) {
      input.focus()
    }
  }, [rows, editorId])

  const validVariables = useMemo(
    () =>
      mode === 'simple'
        ? rows.filter((r) => r.key.trim() !== '')
        : parseEnvTextToRows(rawText),
    [mode, rows, rawText],
  )

  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rows) {
      const k = r.key.trim()
      if (!k) continue
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([k]) => k)
  }, [rows])

  const nonEmptyRows = useMemo(
    () => rows.filter((r) => r.key.trim() !== '' || r.value.trim() !== ''),
    [rows],
  )

  const invalidAdvancedLines = useMemo(() => {
    if (mode !== 'advanced') return []
    const bad: number[] = []
    const lines = rawText.split(/\r?\n/)
    lines.forEach((rawLine, idx) => {
      const trimmed = rawLine.trim()
      if (!trimmed || trimmed.startsWith('#')) return
      const eqIdx = trimmed.indexOf('=')
      const key =
        eqIdx >= 0
          ? trimmed
              .slice(0, eqIdx)
              .trim()
              .replace(/^export\s+/, '')
              .trim()
          : ''
      if (eqIdx < 0 || !key) {
        bad.push(idx + 1)
      }
    })
    return bad
  }, [mode, rawText])

  const allRowsRevealed =
    nonEmptyRows.length > 0 && nonEmptyRows.every((r) => Boolean(revealedRows[r.id]))

  const announceFeedback = (msg: string) => {
    let next = msg
    if (next === lastLiveMsgRef.current) {
      next += '\u00A0'
    }
    lastLiveMsgRef.current = next
    setLiveAnnouncement(next)
  }

  const handleCopy = async (targetKey: string, textToCopy: string, labelDesc: string) => {
    if (!textToCopy) return
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    const ok = await writeClipboardText(textToCopy)
    if (ok) {
      setCopiedTarget(targetKey)
      announceFeedback(`${labelDesc} copiado`)
      copyTimerRef.current = setTimeout(() => {
        setCopiedTarget(null)
        setLiveAnnouncement('')
      }, 2000)
    } else {
      announceFeedback(`Falha ao copiar ${labelDesc}`)
    }
  }

  const emitFromRows = (nextRows: ParsedEnvRow[]) => {
    setRows(nextRows)
    const serialized = serializeRowsToEnvText(nextRows)
    setRawText(serialized)
    lastEmittedRef.current = serialized
    onChange(serialized)
  }

  const handleRowChange = (rowId: string, field: 'key' | 'value', nextVal: string) => {
    const nextRows = rows.map((r) => (r.id === rowId ? { ...r, [field]: nextVal } : r))
    emitFromRows(nextRows)
  }

  const handleAddRow = () => {
    const newId = nextRowId()
    pendingFocusRowIdRef.current = newId
    const nextRows = [...rows, { id: newId, key: '', value: '' }]
    setRows(nextRows)
  }

  const handleRemoveRow = (rowId: string) => {
    setRevealedRows((prev) => {
      const next = { ...prev }
      delete next[rowId]
      return next
    })
    if (rows.length <= 1) {
      emitFromRows([{ id: nextRowId(), key: '', value: '' }])
      return
    }
    emitFromRows(rows.filter((r) => r.id !== rowId))
  }

  const handleKeyPaste = (row: ParsedEnvRow, e: ClipboardEvent<HTMLInputElement>) => {
    if (disabled) return
    const pasted = e.clipboardData.getData('text')
    if (!pasted || !pasted.includes('=')) return

    const hasMultiline = /\r?\n/.test(pasted.trim())
    const isRowEmpty = row.key.trim() === '' && row.value.trim() === ''
    if (!hasMultiline && !isRowEmpty) return

    const parsed = parseEnvTextToRows(pasted)
    if (parsed.length === 0) return

    e.preventDefault()
    const insertedRows: ParsedEnvRow[] = parsed.map((item) => ({
      id: nextRowId(),
      key: item.key,
      value: item.value,
    }))

    const idx = rows.findIndex((r) => r.id === row.id)
    const nextRows = [...rows]
    if (idx >= 0 && isRowEmpty) {
      nextRows.splice(idx, 1, ...insertedRows)
    } else if (idx >= 0) {
      nextRows.splice(idx + 1, 0, ...insertedRows)
    } else {
      nextRows.push(...insertedRows)
    }
    emitFromRows(nextRows)
    announceFeedback(`${insertedRows.length} variável(is) colada(s)`)
  }

  const handleSetMode = (nextMode: 'simple' | 'advanced') => {
    if (nextMode === mode) return
    if (nextMode === 'advanced') {
      const serialized = serializeRowsToEnvText(rows)
      const rawParsed = serializeRowsToEnvText(toStatefulRows(rawText))
      if (rawParsed !== serialized || !rawText.trim()) {
        setRawText(serialized)
      }
      setMode('advanced')
    } else {
      const nextRows = toStatefulRows(rawText)
      setRows(nextRows)
      setMode('simple')
    }
  }

  const handleRawTextChange = (nextText: string) => {
    setRawText(nextText)
    lastEmittedRef.current = nextText
    onChange(nextText)
  }

  const handleToggleRevealAll = () => {
    if (mode === 'advanced') {
      setAdvancedMasked((prev) => !prev)
      return
    }
    if (allRowsRevealed) {
      setRevealedRows({})
    } else {
      const next: Record<string, boolean> = {}
      for (const r of rows) next[r.id] = true
      setRevealedRows(next)
    }
  }

  const handleLoadEnvFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const text = await file.text()
    if (!text.trim()) return

    if (mode === 'advanced') {
      const merged = rawText.trim() ? `${rawText.trimEnd()}\n${text.trim()}` : text.trim()
      handleRawTextChange(merged)
      setRows(toStatefulRows(merged))
      announceFeedback('Arquivo .env carregado')
      return
    }

    const parsed = parseEnvTextToRows(text)
    if (parsed.length === 0) return

    const existingNonEmpty = rows.filter(
      (r) => r.key.trim() !== '' || r.value.trim() !== '',
    )
    const mapByKey = new Map<string, ParsedEnvRow>()
    for (const r of existingNonEmpty) {
      if (r.key.trim()) {
        mapByKey.set(r.key.trim(), { ...r })
      }
    }
    const orphanRows = existingNonEmpty.filter((r) => !r.key.trim())
    for (const item of parsed) {
      const prev = mapByKey.get(item.key)
      if (prev) {
        prev.value = item.value
      } else {
        mapByKey.set(item.key, { id: nextRowId(), key: item.key, value: item.value })
      }
    }
    const mergedRows = [...Array.from(mapByKey.values()), ...orphanRows]
    emitFromRows(
      mergedRows.length > 0 ? mergedRows : [{ id: nextRowId(), key: '', value: '' }],
    )
    announceFeedback(`${parsed.length} variável(is) carregada(s) do arquivo`)
  }

  const hasAtLeastOneKey = rows.some((r) => r.key.trim() !== '')

  return (
    <div className="space-y-2.5 sm:col-span-2">
      <span className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </span>

      <div className="flex items-center gap-2">
        <Label htmlFor={mode === 'advanced' ? editorId : `${editorId}-key-${rows[0]?.id}`}>
          {label}
          {required ? ' *' : ''}
        </Label>
        <Badge variant="secondary" className="font-mono text-[10px]">
          {validVariables.length}{' '}
          {validVariables.length === 1 ? 'variável' : 'variáveis'}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex h-6 items-center gap-1.5 rounded-md border bg-muted/30 px-2">
          <button
            type="button"
            onClick={() => handleSetMode('simple')}
            className={cn(
              'inline-flex items-center gap-1 text-xs transition-colors',
              mode === 'simple'
                ? 'font-medium text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <List className="size-3" aria-hidden="true" />
            Lista
          </button>
          <Switch
            id={`${editorId}-mode-switch`}
            size="sm"
            checked={mode === 'advanced'}
            onCheckedChange={(checked) => handleSetMode(checked ? 'advanced' : 'simple')}
            aria-label="Alternar entre modo Lista e modo ENV"
          />
          <button
            type="button"
            onClick={() => handleSetMode('advanced')}
            className={cn(
              'inline-flex items-center gap-1 text-xs transition-colors',
              mode === 'advanced'
                ? 'font-medium text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <FileCode2 className="size-3" aria-hidden="true" />
            ENV
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {!disabled && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".env,.txt,text/plain"
                className="sr-only"
                tabIndex={-1}
                onChange={handleLoadEnvFile}
              />
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="mr-1 size-3" aria-hidden="true" />
                Carregar .env
              </Button>
            </>
          )}

          {validVariables.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              aria-pressed={mode === 'advanced' ? !advancedMasked : allRowsRevealed}
              onClick={handleToggleRevealAll}
            >
              {(mode === 'advanced' ? !advancedMasked : allRowsRevealed) ? (
                <>
                  <EyeOff className="mr-1 size-3" aria-hidden="true" />
                  Ocultar valores
                </>
              ) : (
                <>
                  <Eye className="mr-1 size-3" aria-hidden="true" />
                  Revelar todos
                </>
              )}
            </Button>
          )}

          {validVariables.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                const textToCopy =
                  mode === 'advanced' && rawText.trim()
                    ? rawText.trim()
                    : serializeRowsToEnvText(rows)
                void handleCopy('all-env', textToCopy, 'Bloco .env')
              }}
            >
              {copiedTarget === 'all-env' ? (
                <Check className="mr-1 size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="mr-1 size-3" aria-hidden="true" />
              )}
              {copiedTarget === 'all-env' ? 'Copiado' : 'Copiar .env'}
            </Button>
          )}
        </div>
      </div>

      {mode === 'simple' ? (
        <div className="space-y-2">
          <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {rows.map((row, index) => {
              const isRevealed = Boolean(revealedRows[row.id])
              const keyInputId = `${editorId}-key-${row.id}`
              const valInputId = `${editorId}-val-${row.id}`
              const trimmedKey = row.key.trim()
              const isKeyRequired =
                (required && !hasAtLeastOneKey && index === 0) ||
                (row.value.trim() !== '' && trimmedKey === '')
              const isDuplicate = trimmedKey !== '' && duplicateKeys.includes(trimmedKey)
              const keyCopyId = `key-${row.id}`
              const valCopyId = `val-${row.id}`

              return (
                <div
                  key={row.id}
                  className="grid grid-cols-1 gap-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_auto] sm:items-center"
                >
                  {/* Campo NOME */}
                  <div
                    className={cn(
                      'flex h-9 items-center overflow-hidden rounded-md border bg-background transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30',
                      isDuplicate && 'border-amber-500/70',
                    )}
                  >
                    <label
                      htmlFor={keyInputId}
                      className="flex h-full shrink-0 select-none items-center border-r bg-muted/60 px-2.5 text-[11px] font-medium text-muted-foreground"
                    >
                      nome
                      <span className="ml-0.5 text-destructive" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <input
                      id={keyInputId}
                      name={`env_key_${index}`}
                      type="text"
                      value={row.key}
                      disabled={disabled}
                      required={isKeyRequired}
                      placeholder="API_BASE_URL"
                      aria-label={`Nome da variável ${index + 1}`}
                      aria-describedby={helpId}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onPaste={(e) => handleKeyPaste(row, e)}
                      onChange={(e) => handleRowChange(row.id, 'key', e.target.value)}
                      className="h-full min-w-0 flex-1 bg-transparent px-2.5 font-mono text-xs outline-none placeholder:text-muted-foreground/60 disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    {trimmedKey !== '' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            keyCopyId,
                            trimmedKey,
                            `Nome da variável ${trimmedKey}`,
                          )
                        }
                        aria-label={`Copiar nome da variável ${trimmedKey}`}
                        className="mr-1 inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                      >
                        {copiedTarget === keyCopyId ? (
                          <Check
                            className="size-3.5 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="size-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Campo VALOR com máscara ***** + Visualizar + Copiar */}
                  <div className="flex h-9 items-center overflow-hidden rounded-md border bg-background transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
                    <label
                      htmlFor={valInputId}
                      className="flex h-full shrink-0 select-none items-center border-r bg-muted/60 px-2.5 text-[11px] font-medium text-muted-foreground"
                    >
                      valor
                    </label>
                    <input
                      id={valInputId}
                      name={`env_val_${index}`}
                      type={isRevealed ? 'text' : 'password'}
                      value={row.value}
                      disabled={disabled}
                      placeholder={isRevealed ? 'Valor da variável...' : '••••••••'}
                      aria-label={`Valor da variável ${trimmedKey || index + 1}`}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => handleRowChange(row.id, 'value', e.target.value)}
                      className="h-full min-w-0 flex-1 bg-transparent px-2.5 font-mono text-xs outline-none placeholder:text-muted-foreground/60 disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <div className="mr-1 flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        aria-pressed={isRevealed}
                        aria-label={
                          isRevealed
                            ? `Ocultar valor da variável ${trimmedKey || index + 1}`
                            : `Visualizar valor da variável ${trimmedKey || index + 1}`
                        }
                        onClick={() =>
                          setRevealedRows((prev) => ({
                            ...prev,
                            [row.id]: !prev[row.id],
                          }))
                        }
                        className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                      >
                        {isRevealed ? (
                          <EyeOff className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="size-3.5" aria-hidden="true" />
                        )}
                      </button>

                      {row.value !== '' && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              valCopyId,
                              row.value,
                              `Valor da variável ${trimmedKey || index + 1}`,
                            )
                          }
                          aria-label={`Copiar valor da variável ${trimmedKey || index + 1}`}
                          className="inline-flex min-h-6 min-w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
                        >
                          {copiedTarget === valCopyId ? (
                            <Check
                              className="size-3.5 text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="size-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Botão Remover linha */}
                  {!disabled && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      onClick={() => handleRemoveRow(row.id)}
                      aria-label={`Remover variável ${trimmedKey || index + 1}`}
                      className="h-9 w-9 shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              )
            })}
          </div>

          {duplicateKeys.length > 0 && (
            <p className="text-xs text-amber-600 dark:text-amber-400" role="status">
              Chave(s) repetida(s) ({duplicateKeys.join(', ')}): a última definição prevalecerá na execução.
            </p>
          )}

          {!disabled && (
            <div className="pt-0.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddRow}
                className="h-8 text-xs"
              >
                <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
                Adicionar variável
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Formato: CHAVE=VALOR (uma por linha, # para comentários)</span>
          </div>
          {advancedMasked ? (
            <Textarea
              id={editorId}
              value={maskEnvTextValues(rawText)}
              readOnly
              rows={7}
              aria-label={`${label} (valores ocultos)`}
              className="font-mono text-xs opacity-90"
            />
          ) : (
            <Textarea
              id={editorId}
              name="envText"
              placeholder={placeholder}
              value={rawText}
              onChange={(e) => handleRawTextChange(e.target.value)}
              disabled={disabled}
              required={required}
              aria-describedby={helpId}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="font-mono text-xs leading-relaxed"
              rows={7}
            />
          )}
          {invalidAdvancedLines.length > 0 && (
            <p className="text-xs text-amber-600 dark:text-amber-400" role="status">
              Linha(s) fora do formato CHAVE=VALOR (serão ignoradas):{' '}
              {invalidAdvancedLines.join(', ')}.
            </p>
          )}
        </div>
      )}

      {helpText && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {helpText}
        </p>
      )}
    </div>
  )
}
