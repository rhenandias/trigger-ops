import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import '@xterm/xterm/css/xterm.css'
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Send,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, type CliTerminalAction } from '@/lib/api'

interface CliTerminalPanelProps {
  providerSlug: string
  action: CliTerminalAction
  sessionKey: number
  onSessionComplete?: (exitCode: number) => void
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function stripAnsi(input: string): string {
  // Remove sequências CSI/OSC para extração limpa de URLs de login
  return input
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
}

function extractAuthUrl(plainText: string): string | null {
  // Junta quebras de linha acidentais no meio de URLs longas de OAuth e captura a última URL https
  const matches = plainText.match(/https:\/\/[^\s"'<>)\]]+/g)
  if (!matches || matches.length === 0) return null
  const authCandidate =
    [...matches]
      .reverse()
      .find((u) =>
        /accounts\.google\.com|claude\.ai|anthropic\.com|auth\.openai\.com|openai\.com|login|oauth|authorize|device/i.test(
          u,
        ),
      ) || matches[matches.length - 1]
  return authCandidate.replace(/[.,;:]+$/, '')
}

export function CliTerminalPanel({
  providerSlug,
  action,
  sessionKey,
  onSessionComplete,
}: CliTerminalPanelProps) {
  const quickInputId = useId()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const exitedRef = useRef(false)
  const onCompleteRef = useRef(onSessionComplete)
  onCompleteRef.current = onSessionComplete

  const [starting, setStarting] = useState(true)
  const [running, setRunning] = useState(false)
  const [exitCode, setExitCode] = useState<number | null>(null)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [detectedUrl, setDetectedUrl] = useState<string | null>(null)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [quickInput, setQuickInput] = useState('')

  // Fila sequencial para envio de teclas sem inversão de ordem
  const pendingInputRef = useRef('')
  const flushTimerRef = useRef<number | null>(null)
  const sendChainRef = useRef<Promise<void>>(Promise.resolve())

  const enqueueTerminalInput = (text: string) => {
    const sid = sessionIdRef.current
    if (!sid || exitedRef.current || !text) return

    pendingInputRef.current += text
    if (flushTimerRef.current !== null) return

    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null
      const chunk = pendingInputRef.current
      pendingInputRef.current = ''
      if (!chunk || !sessionIdRef.current || exitedRef.current) return
      const activeSid = sessionIdRef.current
      sendChainRef.current = sendChainRef.current
        .then(async () => {
          await api.sendAiProviderTerminalInput(providerSlug, activeSid, chunk)
        })
        .catch(() => undefined)
    }, 15)
  }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let disposed = false
    let eventSource: EventSource | null = null
    const utf8Decoder = new TextDecoder('utf-8')
    let rollingText = ''

    setStarting(true)
    setRunning(false)
    setExitCode(null)
    setErrorText(null)
    setDetectedUrl(null)
    setQuickInput('')
    exitedRef.current = false
    sessionIdRef.current = null

    const term = new Terminal({
      cursorBlink: action === 'login',
      convertEol: false,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: 12.5,
      lineHeight: 1.35,
      scrollback: 2000,
      theme: {
        background: '#09090b',
        foreground: '#e4e4e7',
        cursor: '#a1a1aa',
        selectionBackground: '#3f3f46',
      },
    })

    const fitAddon = new FitAddon()
    const webLinksAddon = new WebLinksAddon((_event, uri) => {
      window.open(uri, '_blank', 'noopener,noreferrer')
    })

    term.loadAddon(fitAddon)
    term.loadAddon(webLinksAddon)
    term.open(container)

    try {
      fitAddon.fit()
    } catch {
      // ignora caso container ainda esteja animando
    }

    const dataDisposable = term.onData((data) => {
      enqueueTerminalInput(data)
    })

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return
      try {
        fitAddon.fit()
        const sid = sessionIdRef.current
        if (sid && !exitedRef.current) {
          void api
            .resizeAiProviderTerminal(providerSlug, sid, term.cols, term.rows)
            .catch(() => undefined)
        }
      } catch {
        // ignora erros transitórios de layout
      }
    })
    resizeObserver.observe(container)

    const boot = async () => {
      try {
        const res = await api.startAiProviderTerminal(providerSlug, {
          action,
          cols: term.cols || 92,
          rows: term.rows || 22,
        })
        if (disposed) {
          void api.closeAiProviderTerminal(providerSlug, res.sessionId).catch(() => undefined)
          return
        }

        sessionIdRef.current = res.sessionId
        setStarting(false)
        setRunning(true)
        term.focus()

        const streamUrl = api.getAiProviderTerminalStreamUrl(providerSlug, res.sessionId)
        eventSource = new EventSource(streamUrl)

        const ingestBytes = (bytes: Uint8Array, resetFirst: boolean) => {
          if (resetFirst) {
            term.reset()
            rollingText = ''
          }
          term.write(bytes)
          if (action === 'login') {
            rollingText = (rollingText + utf8Decoder.decode(bytes, { stream: true })).slice(-12000)
            const url = extractAuthUrl(stripAnsi(rollingText))
            if (url) {
              setDetectedUrl(url)
            }
          }
        }

        eventSource.onmessage = (ev) => {
          if (disposed) return
          try {
            const payload = JSON.parse(ev.data) as {
              type: 'init' | 'output' | 'exit' | 'ping'
              data?: string
              exitCode?: number
            }

            if (payload.type === 'init' && payload.data) {
              ingestBytes(base64ToBytes(payload.data), true)
            } else if (payload.type === 'output' && payload.data) {
              ingestBytes(base64ToBytes(payload.data), false)
            } else if (payload.type === 'exit') {
              const code = payload.exitCode ?? 0
              exitedRef.current = true
              setRunning(false)
              setExitCode(code)
              eventSource?.close()
              onCompleteRef.current?.(code)
            }
          } catch {
            // ignora pacotes malformados
          }
        }

        eventSource.onerror = () => {
          if (disposed || exitedRef.current) return
          eventSource?.close()
        }
      } catch (err) {
        if (disposed) return
        const msg = err instanceof Error ? err.message : 'Falha ao iniciar sessão de terminal.'
        setStarting(false)
        setRunning(false)
        setErrorText(msg)
        term.writeln(`\x1b[31mErro: ${msg}\x1b[0m`)
      }
    }

    void boot()

    return () => {
      disposed = true
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current)
        flushTimerRef.current = null
      }
      eventSource?.close()
      resizeObserver.disconnect()
      dataDisposable.dispose()
      term.dispose()

      const sid = sessionIdRef.current
      if (sid && !exitedRef.current) {
        void api.closeAiProviderTerminal(providerSlug, sid).catch(() => undefined)
      }
    }
  }, [providerSlug, action, sessionKey])

  const handleCopyUrl = async () => {
    if (!detectedUrl) return
    try {
      await navigator.clipboard.writeText(detectedUrl)
      setCopiedUrl(true)
      window.setTimeout(() => setCopiedUrl(false), 2000)
    } catch {
      // ignora
    }
  }

  const handleQuickSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!running || exitedRef.current) return
    const value = quickInput.trim()
    enqueueTerminalInput(`${value}\r`)
    setQuickInput('')
  }

  const actionTitle =
    action === 'install'
      ? 'Instalando CLI no ambiente'
      : action === 'update'
        ? 'Atualizando CLI no ambiente'
        : 'Sessão interativa de autenticação'

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{actionTitle}</span>
        {starting || running ? (
          <Badge variant="secondary" className="gap-1.5 text-sky-700 dark:text-sky-400">
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            {starting ? 'Iniciando...' : 'Em execução'}
          </Badge>
        ) : exitCode === 0 ? (
          <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-3" aria-hidden="true" />
            Concluído com sucesso
          </Badge>
        ) : exitCode !== null || errorText ? (
          <Badge variant="destructive" className="gap-1">
            <XCircle className="size-3" aria-hidden="true" />
            Encerrado com erro {exitCode !== null ? `(código ${exitCode})` : ''}
          </Badge>
        ) : null}
      </div>

      {action === 'login' && detectedUrl && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 p-2.5 text-xs">
          <span className="text-muted-foreground">
            Link de login detectado. Abra no navegador para autorizar sua conta:
          </span>
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={handleCopyUrl}>
              {copiedUrl ? (
                <Check className="mr-1.5 size-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="mr-1.5 size-3.5" aria-hidden="true" />
              )}
              {copiedUrl ? 'Copiado' : 'Copiar link'}
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs"
              onClick={() => window.open(detectedUrl, '_blank', 'noopener,noreferrer')}
            >
              <ExternalLink className="mr-1.5 size-3.5" aria-hidden="true" />
              Abrir página de login
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-950 p-2">
        <div ref={containerRef} className="h-72 w-full" />
      </div>

      {action === 'login' && running && (
        <form onSubmit={handleQuickSubmit} className="space-y-1.5">
          <Label htmlFor={quickInputId} className="text-xs text-muted-foreground">
            Você pode interagir direto no terminal acima (setas, Enter, colar) ou enviar o código de autorização por aqui:
          </Label>
          <div className="flex gap-2">
            <Input
              id={quickInputId}
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder="Cole o código de autorização (ou deixe vazio para enviar Enter)..."
              autoComplete="off"
              className="font-mono text-xs"
            />
            <Button type="submit" variant="secondary" size="sm">
              <Send className="mr-1.5 size-3.5" aria-hidden="true" />
              Enviar
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
