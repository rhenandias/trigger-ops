import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Ban,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FilePlus2,
  FileText,
  FlaskConical,
  Globe,
  Loader2,
  Lock,
  Paperclip,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react'
import {
  ArtifactContentViewer,
  ArtifactFormatIcon,
  formatArtifactBytes,
  getArtifactExtension,
  triggerArtifactDownload,
} from '@/components/artifact-content-viewer'
import {
  formatFileSize,
  renderAttachmentIcon,
} from '@/components/attachments-uploader'
import { ExecutionResolutionBadge } from '@/components/execution-resolution'
import { LoadingState } from '@/components/loading-state'
import { MarkdownViewer } from '@/components/markdown-viewer'
import { TablePaginationBar } from '@/components/table-pagination-bar'
import { toastError, toastSuccess } from '@/components/ui/toast'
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
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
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
import { useAuth } from '@/contexts/auth-context'
import {
  paginateClientList,
  resolveBackNavigation,
  useListStateStore,
  usePersistedTablePagination,
} from '@/contexts/list-state-context'
import { api, type ExecutionDetail } from '@/lib/api'
import { renderStatusBadge } from '@/pages/executions-page'

function parseRawLogLines(lines: string[]): {
  readableLogs: string[]
  extractedResponse: string
  hasJsonStreamEvents: boolean
} {
  const readableLogs: string[] = []
  let extractedResponse = ''
  let hasJsonStreamEvents = false
  const seenSteps = new Set<string>()

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue

    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>
        if (
          parsed.event === 'step_update' &&
          parsed.step_update &&
          typeof parsed.step_update === 'object'
        ) {
          hasJsonStreamEvents = true
          const su = parsed.step_update as Record<string, unknown>
          const stepIndex = su.step_index ?? '?'
          const stepType = String(su.step_type || 'step')
          const state = String(su.state || '')

          if (stepType === 'agent_response') {
            if (typeof su.text_delta === 'string') {
              extractedResponse += su.text_delta
            } else if (typeof su.text === 'string' && !extractedResponse) {
              extractedResponse = su.text
            }
            const key = `resp-${stepIndex}`
            if (!seenSteps.has(key)) {
              seenSteps.add(key)
              readableLogs.push('[agy] Redigindo resposta final...')
            }
            continue
          }

          const key = `${stepIndex}-${stepType}-${state}`
          if (!seenSteps.has(key)) {
            seenSteps.add(key)
            const toolName =
              typeof su.tool_name === 'string'
                ? ` (${su.tool_name})`
                : typeof su.name === 'string'
                  ? ` (${su.name})`
                  : ''
            readableLogs.push(
              `[agy] Etapa #${String(stepIndex)}: ${stepType}${toolName}${state ? ` [${state}]` : ''}`,
            )
          }
          continue
        }
      } catch {
        // Não é JSON válido, segue como linha comum
      }
    }

    readableLogs.push(rawLine)
  }

  return {
    readableLogs,
    extractedResponse: extractedResponse.trim(),
    hasJsonStreamEvents,
  }
}

export function ExecutionDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const listStore = useListStateStore()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'
  const { returnPath, returnLabel, returnState } = useMemo(
    () => resolveBackNavigation(location.state, '/executions', 'Execuções'),
    [location.state],
  )
  const [detail, setDetail] = useState<ExecutionDetail | null>(null)
  const [liveLines, setLiveLines] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<
    'response' | 'artifacts' | 'attachments' | 'logs' | 'deliveries' | 'meta'
  >(() =>
    searchParams.get('tab') === 'artifacts'
      ? 'artifacts'
      : searchParams.get('tab') === 'attachments'
        ? 'attachments'
        : 'response',
  )
  const [initialTabSet, setInitialTabSet] = useState(false)
  const [showRawResponse, setShowRawResponse] = useState(false)
  const [showRawLogs, setShowRawLogs] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copiedArtifactId, setCopiedArtifactId] = useState<string | null>(null)
  const [togglingArtifactId, setTogglingArtifactId] = useState<string | null>(null)
  const [canceling, setCanceling] = useState(false)
  const [rerunning, setRerunning] = useState(false)
  const [togglingResolution, setTogglingResolution] = useState(false)
  const [redeliveringId, setRedeliveringId] = useState<string | null>(null)
  const [artifactDialogOpen, setArtifactDialogOpen] = useState(false)
  const [manualTitle, setManualTitle] = useState('')
  const [manualFilename, setManualFilename] = useState('')
  const [manualFilenameTouched, setManualFilenameTouched] = useState(false)
  const [manualIsPublic, setManualIsPublic] = useState(false)
  const [creatingArtifact, setCreatingArtifact] = useState(false)
  const logEndRef = useRef<HTMLDivElement | null>(null)
  const attachmentsPag = usePersistedTablePagination(
    `execution_attachments_${id || 'current'}`,
  )
  const deliveriesPag = usePersistedTablePagination(
    `execution_deliveries_${id || 'current'}`,
  )

  const pagedAttachments = useMemo(
    () =>
      paginateClientList(
        detail?.attachments ?? [],
        attachmentsPag.page,
        attachmentsPag.perPage,
      ),
    [detail?.attachments, attachmentsPag.page, attachmentsPag.perPage],
  )

  const pagedDeliveries = useMemo(
    () =>
      paginateClientList(
        detail?.deliveries ?? [],
        deliveriesPag.page,
        deliveriesPag.perPage,
      ),
    [detail?.deliveries, deliveriesPag.page, deliveriesPag.perPage],
  )

  const fetchDetail = async (isInitial = false) => {
    if (!id) return
    const data = await api.getExecution(id)
    setDetail(data)
    setLiveLines(data.rawLogs ? data.rawLogs.split('\n') : [])
    if (isInitial) {
      const requestedTab = searchParams.get('tab')
      if (requestedTab === 'artifacts') {
        setActiveTab('artifacts')
      } else if (requestedTab === 'attachments') {
        setActiveTab('attachments')
      } else {
        const runningNow = data.status === 'RUNNING' || data.status === 'QUEUED'
        setActiveTab(runningNow ? 'logs' : 'response')
      }
      setInitialTabSet(true)
    }
  }

  useEffect(() => {
    if (!id) return
    setInitialTabSet(false)
    setLiveLines([])
    setShowRawResponse(false)
    setShowRawLogs(false)
    fetchDetail(true)

    const es = new EventSource(api.getExecutionStreamUrl(id))
    const seen = new Set<string>()
    const streamed: string[] = []

    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as {
          event?: string
          line?: string
          status?: string
        }
        if (payload.event === 'line' && typeof payload.line === 'string') {
          streamed.push(payload.line)
          setLiveLines([...streamed])
        } else if (payload.event === 'done') {
          es.close()
          fetchDetail(false).then(() => {
            setActiveTab('response')
          })
        }
      } catch {
        if (!seen.has(event.data)) {
          seen.add(event.data)
          streamed.push(event.data)
          setLiveLines([...streamed])
        }
      }
    }

    es.onerror = () => {
      es.close()
    }

    return () => {
      es.close()
    }
  }, [id])

  useEffect(() => {
    if (activeTab === 'logs') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [liveLines.length, activeTab])

  const { readableLogs, extractedResponse, hasJsonStreamEvents } = useMemo(
    () => parseRawLogLines(liveLines),
    [liveLines],
  )

  const displayResponse = useMemo(() => {
    const saved = detail?.aiResponse?.trim() || ''
    // Para execuções antigas onde o driver gravou apenas "Execução concluída." mas os deltas estão nos logs
    if ((!saved || saved === 'Execução concluída.') && extractedResponse) {
      return extractedResponse
    }
    return saved
  }, [detail?.aiResponse, extractedResponse])

  const handleCopyResponse = async () => {
    if (!displayResponse) return
    await navigator.clipboard.writeText(displayResponse)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const handleCancel = async () => {
    if (!id) return
    setCanceling(true)
    try {
      await api.cancelExecution(id)
      await fetchDetail(false)
    } finally {
      setCanceling(false)
    }
  }

  const handleRerun = async () => {
    if (!id || rerunning) return
    setRerunning(true)
    try {
      const res = await api.rerunExecution(id)
      toastSuccess('Nova execução iniciada com os mesmos parâmetros.')
      navigate(`/executions/${res.executionId}`, {
        state: location.state,
      })
    } catch (err) {
      toastError(
        err instanceof Error
          ? err.message
          : 'Erro ao re-executar este registro.',
      )
    } finally {
      setRerunning(false)
    }
  }

  const handleToggleResolution = async (nextResolved: boolean) => {
    if (!id) return
    setTogglingResolution(true)
    try {
      const res = await api.updateExecutionResolution(id, nextResolved)
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              isResolved: res.isResolved,
              resolvedAt: res.resolvedAt,
              resolvedBy: res.resolvedBy,
            }
          : prev,
      )
      toastSuccess(
        res.isResolved
          ? 'Execução marcada como resolvida.'
          : 'Execução voltou para em aberto.',
      )
    } catch (err) {
      toastError(
        err instanceof Error
          ? err.message
          : 'Erro ao atualizar resolução da execução.',
      )
    } finally {
      setTogglingResolution(false)
    }
  }

  const handleRedeliver = async (channelId: string) => {
    if (!id) return
    setRedeliveringId(channelId)
    try {
      await api.redeliverExecution(id, channelId)
      await fetchDetail(false)
    } finally {
      setRedeliveringId(null)
    }
  }

  const handleDelete = async () => {
    if (!id) return
    await api.deleteExecution(id)
    listStore?.removeSelectedFromList('executions', id)
    listStore?.removeSelectedFromList('dashboard_executions', id)
    const nextState =
      returnState && returnState.restoredSnapshot
        ? {
            ...returnState,
            restoredSnapshot: {
              ...returnState.restoredSnapshot,
              selectedIds: returnState.restoredSnapshot.selectedIds?.filter(
                (selId) => selId !== id,
              ),
            },
          }
        : returnState
    navigate(returnPath, { state: nextState })
  }

  const slugifyFilename = (text: string) => {
    const base =
      text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 100) || 'artefato'
    return `${base}.md`
  }

  const openGenerateArtifactModal = () => {
    if (!detail || !displayResponse) return
    const h1Match = displayResponse.match(/^#\s+(.+)$/m)
    const suggestedTitle =
      h1Match && h1Match[1].trim()
        ? h1Match[1].trim().slice(0, 140)
        : `Relatório — ${detail.automationName}`
    setManualTitle(suggestedTitle)
    setManualFilename(slugifyFilename(suggestedTitle))
    setManualFilenameTouched(false)
    setManualIsPublic(false)
    setArtifactDialogOpen(true)
  }

  const handleManualTitleChange = (nextTitle: string) => {
    setManualTitle(nextTitle)
    if (!manualFilenameTouched) {
      setManualFilename(slugifyFilename(nextTitle))
    }
  }

  const handleCreateManualArtifact = async (e: FormEvent) => {
    e.preventDefault()
    if (!detail || !displayResponse) return
    setCreatingArtifact(true)
    try {
      const created = await api.createManualArtifact({
        executionId: detail.id,
        title: manualTitle.trim() || undefined,
        filename: manualFilename.trim() || undefined,
        content: displayResponse,
        isPublic: manualIsPublic,
      })
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              artifacts: [...(prev.artifacts || []), created],
            }
          : prev,
      )
      setArtifactDialogOpen(false)
      setActiveTab('artifacts')
      toastSuccess('Artefato gerado com sucesso.')
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : 'Erro ao gerar artefato manualmente.',
      )
    } finally {
      setCreatingArtifact(false)
    }
  }

  if (!detail || !initialTabSet) {
    return <LoadingState />
  }

  const isRunning = detail.status === 'RUNNING' || detail.status === 'QUEUED'
  const logsToDisplay = showRawLogs ? liveLines : readableLogs

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            nativeButton={false}
            render={<Link to={returnPath} state={returnState} />}
            aria-label={`Voltar para ${returnLabel}`}
            title={`Voltar para ${returnLabel}`}
          >
            <ArrowLeft className="size-4" />
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {detail.triggerType === 'PLAYGROUND' && (
                <FlaskConical className="size-4 text-pink-600 dark:text-pink-400" />
              )}
              <h1 className="text-xl font-semibold tracking-tight">{detail.automationName}</h1>
              {renderStatusBadge(detail.status)}
              <ExecutionResolutionBadge
                isResolved={detail.isResolved}
                resolvedAt={detail.resolvedAt}
                resolvedBy={detail.resolvedBy}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              ID: <span className="font-mono">{detail.id}</span> · Gatilho: {detail.triggerType}
              {detail.durationMs !== null
                ? ` · Duração: ${(detail.durationMs / 1000).toFixed(1)}s`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isRunning &&
            canEdit &&
            (detail.triggerType === 'PLAYGROUND'
              ? Boolean(detail.playgroundConfig)
              : Boolean(detail.automationId)) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={rerunning}
                onClick={handleRerun}
              >
                {rerunning ? (
                  <Loader2
                    className="mr-2 size-4 animate-spin text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Play
                    className="mr-2 size-4 text-sky-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                )}
                {rerunning ? 'Iniciando...' : 'Re-executar'}
              </Button>
            )}
          {canEdit &&
            (detail.isResolved ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={togglingResolution}
                onClick={() => handleToggleResolution(false)}
              >
                {togglingResolution ? (
                  <Loader2 className="mr-2 size-4 animate-spin text-amber-600 dark:text-amber-400" aria-hidden="true" />
                ) : (
                  <RotateCcw className="mr-2 size-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                )}
                Voltar para em aberto
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={togglingResolution}
                onClick={() => handleToggleResolution(true)}
              >
                {togglingResolution ? (
                  <Loader2 className="mr-2 size-4 animate-spin text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <CheckCheck className="mr-2 size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                )}
                Marcar como resolvida
              </Button>
            ))}
          {canEdit && detail.triggerType === 'PLAYGROUND' && detail.playgroundConfig && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                navigate('/playground', {
                  state: {
                    playgroundConfig: detail.playgroundConfig,
                    inputArgs: detail.inputArgs,
                    attachments: (detail.attachments || []).filter(
                      (a) => a.storedInContainer && !a.ephemeralPurged,
                    ),
                  },
                })
              }
            >
              <FlaskConical className="mr-2 size-4 text-pink-600 dark:text-pink-400" />
              Reabrir no Playground
            </Button>
          )}
          {isRunning && (
            <Button variant="destructive" size="sm" disabled={canceling} onClick={handleCancel}>
              <Ban className="mr-2 size-4" />
              {canceling ? 'Cancelando...' : 'Cancelar execução'}
            </Button>
          )}
          {!isRunning && canEdit && (
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button variant="outline" size="sm" className="text-destructive">
                    <Trash2 className="mr-2 size-4" />
                    Remover
                  </Button>
                }
              />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remover execução do histórico?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Esta execução de <strong>{detail.automationName}</strong> será removida do histórico visível.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDelete}>Remover</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) =>
          setActiveTab(
            v as 'response' | 'artifacts' | 'attachments' | 'logs' | 'deliveries' | 'meta',
          )
        }
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="response" className="gap-2">
            <Bot className="size-4 text-violet-600 dark:text-violet-400" />
            Resposta
          </TabsTrigger>
          <TabsTrigger value="artifacts" className="gap-2">
            <FileText className="size-4 text-indigo-600 dark:text-indigo-400" />
            Artefatos ({detail.artifacts?.length || 0})
          </TabsTrigger>
          <TabsTrigger value="attachments" className="gap-2">
            <Paperclip className="size-4 text-cyan-600 dark:text-cyan-400" />
            Anexos ({detail.attachments?.length || 0})
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-2">
            <Terminal className="size-4 text-emerald-600 dark:text-emerald-400" />
            Logs ({logsToDisplay.length})
          </TabsTrigger>
          <TabsTrigger value="deliveries" className="gap-2">
            <Send className="size-4 text-sky-600 dark:text-sky-400" />
            Entregas ({detail.deliveries?.length || 0})
          </TabsTrigger>
          <TabsTrigger value="meta">Parâmetros & Tokens</TabsTrigger>
        </TabsList>

        <TabsContent value="response">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base">Saída da Análise</CardTitle>
                <CardDescription>
                  {detail.aiProviderUsed
                    ? `Provedor: ${detail.aiProviderUsed} (${detail.aiModelUsed || 'padrão'})`
                    : 'Execução de script puro'}
                </CardDescription>
              </div>
              {displayResponse && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {canEdit && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={openGenerateArtifactModal}
                    >
                      <FilePlus2 className="mr-1.5 size-3.5 text-fuchsia-600 dark:text-fuchsia-400" />
                      Gerar artefato
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowRawResponse((prev) => !prev)}
                  >
                    {showRawResponse ? (
                      <>
                        <FileText className="mr-1.5 size-3.5" />
                        Formatado
                      </>
                    ) : (
                      <>
                        <Code2 className="mr-1.5 size-3.5" />
                        Texto bruto
                      </>
                    )}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={handleCopyResponse}>
                    {copied ? (
                      <>
                        <Check className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1.5 size-3.5" />
                        Copiar
                      </>
                    )}
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {!displayResponse ? (
                <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
                  {isRunning ? 'Aguardando conclusão da execução...' : 'Sem saída registrada.'}
                </div>
              ) : showRawResponse || !detail.aiProviderUsed ? (
                <pre className="overflow-x-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-4 font-mono text-xs leading-relaxed">
                  {displayResponse}
                </pre>
              ) : (
                <div className="rounded-lg border bg-card/50 p-5">
                  <MarkdownViewer content={displayResponse} />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="artifacts" className="space-y-4">
          {!detail.artifacts || detail.artifacts.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                <FileText className="mb-2.5 size-8 text-muted-foreground/50" />
                <p className="text-sm font-medium">Nenhum artefato gerado nesta execução</p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Para gerar artefatos (.md, .csv, .json, etc.), habilite a opção &quot;Habilitar geração de artefatos&quot; nas configurações desta automação.
                </p>
              </CardContent>
            </Card>
          ) : (
            detail.artifacts.map((art) => {
              const artExt = getArtifactExtension(art.filename, art.extension)
              const downloadUrl = api.getArtifactDownloadUrl(art.id)
              return (
                <Card key={art.id}>
                  <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <ArtifactFormatIcon filename={art.filename} extension={art.extension} />
                        <span>{art.title}</span>
                        <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px]">
                          {artExt.replace(/^\./, '').toUpperCase()}
                        </Badge>
                      </CardTitle>
                      <CardDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono">{art.filename}</span>
                        <span>•</span>
                        <span>{formatArtifactBytes(art.sizeBytes)}</span>
                        {art.summary && (
                          <>
                            <span>•</span>
                            <span>{art.summary}</span>
                          </>
                        )}
                        <span>•</span>
                        <span>{new Date(art.createdAt).toLocaleString('pt-BR')}</span>
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5 rounded-md border px-2.5 py-1">
                        <Switch
                          checked={art.isPublic}
                          disabled={!canEdit || togglingArtifactId === art.id}
                          onCheckedChange={async (checked) => {
                            setTogglingArtifactId(art.id)
                            try {
                              const updated = await api.updateArtifactVisibility(art.id, checked)
                              setDetail((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      artifacts: (prev.artifacts || []).map((item) =>
                                        item.id === art.id
                                          ? { ...item, isPublic: updated.isPublic }
                                          : item,
                                      ),
                                    }
                                  : prev,
                              )
                            } finally {
                              setTogglingArtifactId(null)
                            }
                          }}
                          aria-label={`Alternar visibilidade pública de ${art.title}`}
                        />
                        <span className="flex items-center gap-1 text-xs font-medium">
                          {art.isPublic ? (
                            <>
                              <Globe className="size-3 text-emerald-600 dark:text-emerald-400" />
                              Público
                            </>
                          ) : (
                            <>
                              <Lock className="size-3 text-muted-foreground" />
                              Privado
                            </>
                          )}
                        </span>
                      </div>

                      {art.isPublic && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              await navigator.clipboard.writeText(art.publicUrl)
                              setCopiedArtifactId(art.id)
                              setTimeout(
                                () =>
                                  setCopiedArtifactId((prev) => (prev === art.id ? null : prev)),
                                2000,
                              )
                            }}
                          >
                            {copiedArtifactId === art.id ? (
                              <>
                                <Check className="mr-1.5 size-3.5 text-emerald-600 dark:text-emerald-400" />
                                Link copiado
                              </>
                            ) : (
                              <>
                                <Copy className="mr-1.5 size-3.5" />
                                Link público
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            render={
                              <a
                                href={`/p/artifacts/${art.publicToken}`}
                                target="_blank"
                                rel="noopener noreferrer"
                              />
                            }
                          >
                            <ExternalLink className="mr-1.5 size-3.5" />
                            Abrir
                          </Button>
                        </>
                      )}

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => triggerArtifactDownload(downloadUrl, art.filename)}
                      >
                        <Download className="mr-1.5 size-3.5" />
                        Baixar {artExt}
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="rounded-lg border bg-card/50 p-5">
                      <ArtifactContentViewer
                        filename={art.filename}
                        extension={art.extension}
                        mimeType={art.mimeType}
                        content={art.content}
                        contentTruncated={art.contentTruncated}
                        isBinary={art.isBinary}
                        sizeBytes={art.sizeBytes}
                        downloadUrl={downloadUrl}
                        compact
                      />
                    </div>
                  </CardContent>
                </Card>
              )
            })
          )}
        </TabsContent>

        <TabsContent value="attachments">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Anexos de Entrada</CardTitle>
              <CardDescription>
                Arquivos fornecidos como insumo para o agente nesta execução.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!detail.attachments || detail.attachments.length === 0 ? (
                <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
                  Nenhum anexo de entrada foi utilizado nesta execução.
                </div>
              ) : (
                <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Arquivo</TableHead>
                      <TableHead>Origem</TableHead>
                      <TableHead>Tipo / MIME</TableHead>
                      <TableHead>Tamanho</TableHead>
                      <TableHead>Armazenamento</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedAttachments.items.map((att) => (
                      <TableRow key={att.id}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            {renderAttachmentIcon(att.extension, att.mimeType)}
                            <span className="truncate">{att.filename}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[11px]">
                            {att.origin === 'AUTOMATION'
                              ? 'Fixo da Automação'
                              : 'Avulso da Execução'}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {att.mimeType}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatFileSize(att.sizeBytes)}
                        </TableCell>
                        <TableCell>
                          {att.storedInContainer && !att.ephemeralPurged ? (
                            <Badge
                              variant="secondary"
                              className="gap-1 text-[11px] text-emerald-700 dark:text-emerald-400"
                            >
                              <CheckCircle2 className="size-3" />
                              Salvo no container
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-[11px] text-muted-foreground"
                            >
                              Removido após execução (modo efêmero)
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {att.storedInContainer && !att.ephemeralPurged ? (
                            <Button
                              variant="outline"
                              size="sm"
                              render={
                                <a
                                  href={api.getAttachmentDownloadUrl(att.id)}
                                  download={att.filename}
                                />
                              }
                            >
                              <Download className="mr-1.5 size-3.5" />
                              Baixar
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <TablePaginationBar
                  total={pagedAttachments.total}
                  page={pagedAttachments.page}
                  perPage={pagedAttachments.perPage}
                  totalPages={pagedAttachments.totalPages}
                  onPageChange={attachmentsPag.setPage}
                  onPerPageChange={attachmentsPag.setPerPage}
                />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="logs">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base">Terminal de Execução (SSE)</CardTitle>
                <CardDescription>
                  Saída em tempo real com segredos automaticamente mascarados ([REDACTED]).
                </CardDescription>
              </div>
              {hasJsonStreamEvents && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowRawLogs((prev) => !prev)}
                >
                  {showRawLogs ? 'Ver resumo legível' : 'Ver JSON bruto'}
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[420px] rounded-md border bg-zinc-950 p-4 font-mono text-xs text-zinc-100">
                {logsToDisplay.length === 0 ? (
                  <div className="text-zinc-500">Aguardando saída do worker...</div>
                ) : (
                  logsToDisplay.map((line, i) => (
                    <div key={i} className="whitespace-pre-wrap break-words leading-5">
                      {line}
                    </div>
                  ))
                )}
                <div ref={logEndRef} />
              </ScrollArea>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="deliveries">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Entregas de Notificação</CardTitle>
              <CardDescription>
                Registro de envio automático desta execução para os canais vinculados (Microsoft Teams, Webhooks, etc.).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!detail.deliveries || detail.deliveries.length === 0 ? (
                <div className="rounded-md border bg-muted/30 p-4 text-sm text-muted-foreground">
                  Nenhuma notificação disparada para esta execução.
                </div>
              ) : (
                <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Canal</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>HTTP</TableHead>
                      <TableHead>Horário</TableHead>
                      <TableHead>Detalhes</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedDeliveries.items.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="font-medium">{d.channelName}</TableCell>
                        <TableCell>
                          {d.status === 'SENT' ? (
                            <Badge
                              variant="secondary"
                              className="gap-1 text-emerald-700 dark:text-emerald-400"
                            >
                              <CheckCircle2 className="size-3" /> Enviado
                            </Badge>
                          ) : d.status === 'FAILED' ? (
                            <Badge variant="destructive" className="gap-1">
                              <XCircle className="size-3" /> Falha
                            </Badge>
                          ) : d.status === 'SKIPPED' ? (
                            <Badge variant="outline" className="gap-1 text-muted-foreground">
                              <Ban className="size-3" /> Suprimido
                            </Badge>
                          ) : (
                            <Badge variant="outline">{d.status}</Badge>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {d.httpStatus ?? '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {d.sentAt ? new Date(d.sentAt).toLocaleString('pt-BR') : '—'}
                        </TableCell>
                        <TableCell
                          className="max-w-xs truncate text-xs text-muted-foreground"
                          title={d.errorMessage || 'Entregue com sucesso'}
                        >
                          {d.errorMessage || 'Entregue com sucesso'}
                        </TableCell>
                        <TableCell className="text-right">
                          {canEdit && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={redeliveringId === d.channelId}
                              onClick={() => handleRedeliver(d.channelId)}
                            >
                              {redeliveringId === d.channelId ? (
                                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="mr-1.5 size-3.5" />
                              )}
                              {d.status === 'SKIPPED' ? 'Enviar' : 'Reenviar'}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <TablePaginationBar
                  total={pagedDeliveries.total}
                  page={pagedDeliveries.page}
                  perPage={pagedDeliveries.perPage}
                  totalPages={pagedDeliveries.totalPages}
                  onPageChange={deliveriesPag.setPage}
                  onPerPageChange={deliveriesPag.setPerPage}
                />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="meta">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Parâmetros de Entrada</CardTitle>
              </CardHeader>
              <CardContent>
                <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">
                  {JSON.stringify(detail.inputArgs || {}, null, 2)}
                </pre>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Uso de Tokens & Metadados</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">Exit Code: {detail.exitCode ?? '—'}</Badge>
                  <Badge variant="outline">Disparado por: {detail.triggeredBy || 'sistema'}</Badge>
                  <Badge variant="outline">
                    Resolução:{' '}
                    {detail.isResolved
                      ? `Resolvida${detail.resolvedBy ? ` por ${detail.resolvedBy}` : ''}${
                          detail.resolvedAt
                            ? ` em ${new Date(detail.resolvedAt).toLocaleString('pt-BR')}`
                            : ''
                        }`
                      : 'Em aberto'}
                  </Badge>
                </div>
                <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs">
                  {JSON.stringify(
                    detail.tokenUsage || { info: 'Sem consumo de tokens registrado' },
                    null,
                    2,
                  )}
                </pre>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={artifactDialogOpen} onOpenChange={setArtifactDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleCreateManualArtifact} className="space-y-4">
            <DialogHeader>
              <div className="flex items-center gap-2">
                <FilePlus2 className="size-5 text-fuchsia-600 dark:text-fuchsia-400" />
                <DialogTitle>Gerar artefato desta resposta</DialogTitle>
              </div>
              <DialogDescription>
                Cria um documento Markdown vinculado a esta execução a partir da resposta gerada, permitindo controlar sua visibilidade.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="manual-artifact-title">Título do artefato</Label>
                <Input
                  id="manual-artifact-title"
                  value={manualTitle}
                  onChange={(e) => handleManualTitleChange(e.target.value)}
                  placeholder="Ex: Relatório de Diagnóstico"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-artifact-filename">Nome do arquivo (.md)</Label>
                <Input
                  id="manual-artifact-filename"
                  value={manualFilename}
                  onChange={(e) => {
                    setManualFilenameTouched(true)
                    setManualFilename(e.target.value)
                  }}
                  placeholder="relatorio-diagnostico.md"
                  className="font-mono text-xs"
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3">
                <div className="space-y-0.5">
                  <Label
                    htmlFor="manual-artifact-public"
                    className="flex cursor-pointer items-center gap-1.5 text-sm font-medium"
                  >
                    <Globe
                      className={`size-3.5 ${
                        manualIsPublic
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-muted-foreground'
                      }`}
                    />
                    <span>Tornar artefato público</span>
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Por padrão o artefato é criado como privado. Ative esta opção para disponibilizá-lo via link público sem login.
                  </p>
                </div>
                <Switch
                  id="manual-artifact-public"
                  checked={manualIsPublic}
                  onCheckedChange={setManualIsPublic}
                  aria-label="Tornar artefato público"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setArtifactDialogOpen(false)}
                disabled={creatingArtifact}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={creatingArtifact}>
                {creatingArtifact ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Gerando...
                  </>
                ) : (
                  <>
                    <FilePlus2 className="mr-2 size-4" />
                    Gerar artefato
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
