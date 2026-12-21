import {
  forwardRef,
  Fragment,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react'
import { Check, Copy, Terminal } from 'lucide-react'
import { cn } from '@/lib/utils'

const BASH_KEYWORDS = new Set([
  'if',
  'then',
  'else',
  'elif',
  'fi',
  'for',
  'in',
  'do',
  'done',
  'while',
  'until',
  'case',
  'esac',
  'select',
  'function',
  'return',
  'exit',
  'local',
  'export',
  'readonly',
  'declare',
  'typeset',
  'unset',
  'shift',
  'trap',
  'break',
  'continue',
  'source',
])

const COMMAND_PREFIX_WRAPPERS = new Set([
  'sudo',
  'env',
  'time',
  'nohup',
  'xargs',
  'command',
  'builtin',
  'exec',
])

const COMMAND_RESET_KEYWORDS = new Set(['then', 'else', 'elif', 'do'])

function renderDoubleQuotedTokens(segment: string): ReactNode[] {
  const parts: ReactNode[] = []
  const varRegex = /\$(?:\{[A-Za-z_][A-Za-z0-9_:-]*\}|[A-Za-z_][A-Za-z0-9_]*|[0-9?@*#!-])/g
  let lastIdx = 0
  let match: RegExpExecArray | null

  while ((match = varRegex.exec(segment)) !== null) {
    const idx = match.index
    if (idx > 0 && segment[idx - 1] === '\\') {
      continue
    }
    if (idx > lastIdx) {
      parts.push(segment.slice(lastIdx, idx))
    }
    parts.push(
      <span
        key={`v-${idx}`}
        className="text-cyan-700 dark:text-cyan-300"
      >
        {match[0]}
      </span>,
    )
    lastIdx = idx + match[0].length
  }

  if (lastIdx < segment.length) {
    parts.push(segment.slice(lastIdx))
  }

  return parts
}

function tokenizeBashLine(line: string, lineIndex: number): ReactNode[] {
  if (line.length === 0) return []

  if (lineIndex === 0 && line.startsWith('#!')) {
    return [
      <span key="shebang" className="text-violet-600 dark:text-violet-400">
        {line}
      </span>,
    ]
  }

  const nodes: ReactNode[] = []
  const len = line.length
  let i = 0
  let expectCommand = true
  let inAssignmentValue = false

  while (i < len) {
    const ch = line[i]

    // 1. Espaços e tabulações
    if (ch === ' ' || ch === '\t') {
      let end = i + 1
      while (end < len && (line[end] === ' ' || line[end] === '\t')) {
        end += 1
      }
      nodes.push(line.slice(i, end))
      inAssignmentValue = false
      i = end
      continue
    }

    // 2. Comentários (# no início ou precedidos de espaço/delimitador)
    if (
      ch === '#' &&
      !inAssignmentValue &&
      (i === 0 || /[ \t;|&(]/.test(line[i - 1]))
    ) {
      nodes.push(
        <span key={i} className="text-slate-400 dark:text-zinc-500">
          {line.slice(i)}
        </span>,
      )
      break
    }

    // 3. String entre aspas simples ('...')
    if (ch === "'") {
      let end = i + 1
      while (end < len && line[end] !== "'") {
        end += 1
      }
      if (end < len) end += 1
      nodes.push(
        <span key={i} className="text-amber-700 dark:text-amber-300">
          {line.slice(i, end)}
        </span>,
      )
      if (!inAssignmentValue) expectCommand = false
      i = end
      continue
    }

    // 4. String entre aspas duplas ("...") com interpolação de variáveis
    if (ch === '"') {
      let end = i + 1
      while (end < len) {
        if (line[end] === '\\') {
          end += 2
          continue
        }
        if (line[end] === '"') {
          end += 1
          break
        }
        end += 1
      }
      const slice = line.slice(i, end)
      nodes.push(
        <span key={i} className="text-amber-700 dark:text-amber-300">
          {renderDoubleQuotedTokens(slice)}
        </span>,
      )
      if (!inAssignmentValue) expectCommand = false
      i = end
      continue
    }

    // 5. Expansão de variáveis e subshell ($VAR, ${VAR}, $(...))
    if (ch === '$') {
      if (line[i + 1] === '(') {
        nodes.push(
          <span key={i} className="text-rose-600 dark:text-rose-400">
            $(
          </span>,
        )
        expectCommand = true
        inAssignmentValue = false
        i += 2
        continue
      }
      const rest = line.slice(i)
      const varMatch = rest.match(
        /^\$(?:\{[^}\n]*\}?|[A-Za-z_][A-Za-z0-9_]*|[0-9?@*#!-])/,
      )
      if (varMatch) {
        nodes.push(
          <span key={i} className="text-cyan-700 dark:text-cyan-300">
            {varMatch[0]}
          </span>,
        )
        if (!inAssignmentValue) expectCommand = false
        i += varMatch[0].length
        continue
      }
    }

    // 6. Redirecionamentos (2>&1, >&2, &>, >>, <<, >, <) e operadores (&&, ||, |, ;, (, ))
    const rest = line.slice(i)
    const redirMatch = rest.match(/^(?:[0-9]*>&[0-9]+|&>>|&>|[0-9]*>>|<<-?|<>|[0-9]*>[&|]?|<&?)/)
    if (redirMatch && !inAssignmentValue) {
      nodes.push(
        <span key={i} className="text-rose-600 dark:text-rose-400">
          {redirMatch[0]}
        </span>,
      )
      i += redirMatch[0].length
      continue
    }

    const opMatch = rest.match(/^(?:&&|\|\||;;|[|;&()`])/)
    if (opMatch) {
      const op = opMatch[0]
      nodes.push(
        <span key={i} className="text-rose-600 dark:text-rose-400">
          {op}
        </span>,
      )
      inAssignmentValue = false
      if (op === '|' || op === '||' || op === '&&' || op === ';' || op === '(' || op === '`') {
        expectCommand = true
      }
      i += op.length
      continue
    }

    // 7. Atribuição de variável de ambiente (ex.: HOME=/tmp comando ...)
    if (!inAssignmentValue) {
      const assignMatch = rest.match(/^([A-Za-z_][A-Za-z0-9_]*)(=)/)
      if (assignMatch && expectCommand) {
        nodes.push(
          <span key={i} className="text-cyan-700 dark:text-cyan-300">
            {assignMatch[1]}
          </span>,
          <span key={`${i}-eq`} className="text-rose-600 dark:text-rose-400">
            =
          </span>,
        )
        inAssignmentValue = true
        i += assignMatch[0].length
        continue
      }
    }

    // 8. Palavras (comandos, keywords, flags, números, argumentos)
    const wordMatch = rest.match(/^[^\s'"$|;&()<>`]+/)
    if (wordMatch) {
      const word = wordMatch[0]

      if (inAssignmentValue) {
        nodes.push(word)
      } else if (BASH_KEYWORDS.has(word)) {
        nodes.push(
          <span key={i} className="text-purple-700 dark:text-purple-400">
            {word}
          </span>,
        )
        expectCommand = COMMAND_RESET_KEYWORDS.has(word)
      } else if (expectCommand) {
        nodes.push(
          <span key={i} className="text-emerald-700 dark:text-emerald-400">
            {word}
          </span>,
        )
        expectCommand = COMMAND_PREFIX_WRAPPERS.has(word)
      } else if (word.startsWith('-')) {
        nodes.push(
          <span key={i} className="text-sky-700 dark:text-sky-400">
            {word}
          </span>,
        )
      } else if (/^\d+$/.test(word)) {
        nodes.push(
          <span key={i} className="text-orange-600 dark:text-orange-400">
            {word}
          </span>,
        )
      } else {
        nodes.push(word)
      }

      i += word.length
      continue
    }

    // 9. Fallback seguro de caractere único
    nodes.push(ch)
    i += 1
  }

  return nodes
}

export interface BashScriptEditorProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> {
  value: string
  isDraggingOver?: boolean
}

export const BashScriptEditor = forwardRef<
  HTMLTextAreaElement,
  BashScriptEditorProps
>(function BashScriptEditor(
  {
    value,
    rows = 13,
    placeholder = '#!/usr/bin/env bash',
    isDraggingOver = false,
    disabled = false,
    className,
    ...textareaProps
  },
  forwardedRef,
) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null)
  useImperativeHandle(
    forwardedRef,
    () => innerRef.current as HTMLTextAreaElement,
  )

  const [copied, setCopied] = useState(false)

  const rawLines = useMemo(() => value.split('\n'), [value])
  const lineCount = rawLines.length

  const highlightedLines = useMemo(
    () => (value ? rawLines.map((line, idx) => tokenizeBashLine(line, idx)) : null),
    [value, rawLines],
  )

  const handleCopy = async () => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignora erro de permissão da área de transferência
    }
  }

  // Altura inicial proporcional ao número de linhas configurado (24px por linha + 24px de padding)
  const initialBodyHeightPx = Math.max(168, rows * 24 + 24)

  return (
    <div
      className={cn(
        'group/bash-editor flex flex-col overflow-hidden rounded-lg border border-input bg-zinc-50/80 transition-all focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-zinc-950/70',
        isDraggingOver && 'border-primary ring-2 ring-primary/30',
        disabled && 'opacity-65',
        className,
      )}
    >
      {/* Barra superior temática de Shell / Bash */}
      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-zinc-100/90 px-3 py-1.5 text-[11px] text-muted-foreground select-none dark:bg-zinc-900/80">
        <div className="flex items-center gap-1.5">
          <Terminal
            className="size-3.5 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <span className="font-mono font-medium text-foreground/85">bash</span>
          <span className="text-muted-foreground/70">· Shell Script</span>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[10px] text-muted-foreground/80">
            {lineCount} {lineCount === 1 ? 'linha' : 'linhas'}
          </span>
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={copied ? 'Script copiado' : 'Copiar script Bash'}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copied ? (
                <>
                  <Check
                    className="size-3 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="size-3" aria-hidden="true" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Área rolável compartilhada entre numeração de linhas, sintaxe colorida e textarea nativo */}
      <div
        style={{ height: `${initialBodyHeightPx}px`, minHeight: '140px' }}
        className="relative w-full resize-y overflow-auto"
      >
        <div className="flex min-h-full w-max min-w-full items-stretch">
          {/* Coluna de numeração de linhas fixa na horizontal e sincronizada na vertical */}
          <div
            aria-hidden="true"
            onClick={() => innerRef.current?.focus()}
            className="sticky left-0 z-10 shrink-0 cursor-text border-r border-border/60 bg-zinc-100/95 px-2.5 py-3 text-right font-mono text-xs leading-6 text-muted-foreground/65 select-none dark:bg-zinc-900/95"
          >
            {rawLines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>

          {/* Sobreposição 1:1 via CSS Grid: <pre> colorido embaixo + <textarea> transparente em cima */}
          <div className="relative grid min-h-full flex-1">
            <pre
              aria-hidden="true"
              className="pointer-events-none col-start-1 row-start-1 m-0 w-max min-w-full px-3 py-3 font-mono text-xs leading-6 tracking-normal whitespace-pre text-foreground [font-variant-ligatures:none] [tab-size:2]"
            >
              {!value ? (
                <span className="text-muted-foreground/55">{placeholder}</span>
              ) : (
                rawLines.map((rawLine, idx) => {
                  const tokenLine = highlightedLines?.[idx]
                  const isEmpty = rawLine.length === 0 || !tokenLine || tokenLine.length === 0
                  const isLast = idx === rawLines.length - 1
                  return (
                    <Fragment key={idx}>
                      {isEmpty ? (isLast ? '\u200B' : '') : tokenLine}
                      {!isLast ? '\n' : ''}
                    </Fragment>
                  )
                })
              )}
            </pre>

            <textarea
              {...textareaProps}
              ref={innerRef}
              value={value}
              disabled={disabled}
              rows={1}
              wrap="off"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              aria-placeholder={placeholder}
              className="col-start-1 row-start-1 m-0 h-full w-full resize-none overflow-hidden border-0 bg-transparent px-3 py-3 font-mono text-xs leading-6 tracking-normal whitespace-pre text-transparent caret-foreground outline-none selection:bg-primary/20 selection:text-transparent disabled:cursor-not-allowed [font-variant-ligatures:none] [tab-size:2]"
            />
          </div>
        </div>
      </div>
    </div>
  )
})
