import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  Check,
  Copy,
  Download,
  FileText,
  Lock,
  Moon,
  Sun,
} from 'lucide-react'
import { LoadingState } from '@/components/loading-state'
import { MarkdownViewer } from '@/components/markdown-viewer'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { defaultSquareLogo, useBranding } from '@/contexts/branding-context'
import {
  api,
  type PublicArtifactDetail,
  type PublicArtifactItem,
  type PublicExecutionArtifactsResponse,
} from '@/lib/api'

function downloadMarkdown(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.md') ? filename : `${filename}.md`
  a.click()
  URL.revokeObjectURL(url)
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

interface PublicArtifactPageProps {
  mode: 'single' | 'execution'
}

export function PublicArtifactPage({ mode }: PublicArtifactPageProps) {
  const { token } = useParams<{ token: string }>()
  const { branding } = useBranding()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [singleData, setSingleData] = useState<PublicArtifactDetail | null>(null)
  const [executionData, setExecutionData] =
    useState<PublicExecutionArtifactsResponse | null>(null)
  const [selectedToken, setSelectedToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem('trigger_ops_theme') === 'dark',
  )

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    localStorage.setItem('trigger_ops_theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  useEffect(() => {
    if (!token) {
      setError('Artefato indisponível ou privado.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    setSingleData(null)
    setExecutionData(null)

    if (mode === 'single') {
      api
        .getPublicArtifact(token)
        .then((res) => setSingleData(res))
        .catch(() => setError('Este artefato não está disponível ou foi definido como privado.'))
        .finally(() => setLoading(false))
    } else {
      api
        .getPublicExecutionArtifacts(token)
        .then((res) => {
          setExecutionData(res)
          if (res.artifacts.length > 0) {
            setSelectedToken(res.artifacts[0].publicToken)
          }
        })
        .catch(() =>
          setError('Os artefatos desta execução não estão disponíveis ou foram definidos como privados.'),
        )
        .finally(() => setLoading(false))
    }
  }, [mode, token])

  const activeArtifact: PublicArtifactItem | PublicArtifactDetail | null =
    mode === 'single'
      ? singleData
      : executionData?.artifacts.find((a) => a.publicToken === selectedToken) ??
        executionData?.artifacts[0] ??
        null

  const automationName =
    mode === 'single' ? singleData?.automationName : executionData?.automationName
  const executionDate =
    mode === 'single' ? singleData?.executionDate : executionData?.executionDate

  const handleCopyMarkdown = async () => {
    if (!activeArtifact) return
    await navigator.clipboard.writeText(activeArtifact.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md">
              <img
                src={branding.menuExpandedLogoDataUrl || defaultSquareLogo}
                alt="Logo"
                className="size-8 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">
                {automationName || 'Trigger Ops'}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                Artefato público{executionDate ? ` · ${new Date(executionDate).toLocaleString('pt-BR')}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {activeArtifact && (
              <>
                <Button variant="outline" size="sm" onClick={handleCopyMarkdown}>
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
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadMarkdown(activeArtifact.filename, activeArtifact.content)
                  }
                >
                  <Download className="mr-1.5 size-3.5" />
                  Baixar .md
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Alternar tema"
            >
              {darkMode ? (
                <Sun className="size-4 text-amber-500" />
              ) : (
                <Moon className="size-4 text-slate-600" />
              )}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {loading ? (
          <LoadingState />
        ) : error || !activeArtifact ? (
          <Card className="mx-auto max-w-lg">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Lock className="mb-3 size-10 text-muted-foreground/50" />
              <h1 className="text-base font-semibold">Conteúdo indisponível</h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {error || 'Este artefato não existe ou não está disponível publicamente.'}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {mode === 'execution' && executionData && executionData.artifacts.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                {executionData.artifacts.map((art) => {
                  const isActive = art.publicToken === activeArtifact.filename ||
                    ('publicToken' in activeArtifact &&
                      art.publicToken === activeArtifact.publicToken)
                  return (
                    <Button
                      key={art.publicToken}
                      variant={isActive ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setSelectedToken(art.publicToken)}
                      className="gap-1.5"
                    >
                      <FileText className="size-3.5" />
                      {art.title}
                    </Button>
                  )
                })}
              </div>
            )}

            <Card>
              <CardContent className="p-6 sm:p-8">
                <div className="mb-6 border-b pb-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                      {activeArtifact.title}
                    </h1>
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {activeArtifact.filename}
                    </Badge>
                  </div>
                  {activeArtifact.summary && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {activeArtifact.summary}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>Gerado em {new Date(activeArtifact.createdAt).toLocaleString('pt-BR')}</span>
                    <span>•</span>
                    <span>{formatBytes(activeArtifact.sizeBytes)}</span>
                  </div>
                </div>

                <MarkdownViewer content={activeArtifact.content} />
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  )
}
