import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bot,
  ExternalLink,
  FileCode2,
  FileText,
  FolderGit2,
  History,
  KeyRound,
  MessageSquare,
} from 'lucide-react'
import { LoadingState } from '@/components/loading-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { api, type ExecutionSummary } from '@/lib/api'
import { renderStatusBadge } from '@/pages/executions-page'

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

export function DashboardPage() {
  const navigate = useNavigate()
  const [automationsCount, setAutomationsCount] = useState(0)
  const [credsCount, setCredsCount] = useState(0)
  const [reposCount, setReposCount] = useState(0)
  const [reposDiskBytes, setReposDiskBytes] = useState(0)
  const [providersCount, setProvidersCount] = useState(0)
  const [channelsCount, setChannelsCount] = useState(0)
  const [artifactsCount, setArtifactsCount] = useState(0)
  const [publicArtifactsCount, setPublicArtifactsCount] = useState(0)
  const [recentExecs, setRecentExecs] = useState<ExecutionSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      api.listAutomations().catch(() => []),
      api.listCredentials().catch(() => []),
      api.listRepositories().catch(() => ({
        items: [],
        summary: { totalCount: 0, readyCount: 0, totalDiskBytes: 0, baseDir: '/data/repos' },
      })),
      api.listAiProviders().catch(() => []),
      api.listChannels().catch(() => []),
      api.listArtifacts().catch(() => []),
      api.listExecutions().catch(() => []),
    ])
      .then(([automations, creds, reposRes, providers, channels, artifacts, execs]) => {
        setAutomationsCount(automations.filter((a) => a.isEnabled).length)
        setCredsCount(creds.length)
        setReposCount(reposRes.summary.totalCount)
        setReposDiskBytes(reposRes.summary.totalDiskBytes)
        setProvidersCount(providers.filter((p) => p.status?.authenticated).length)
        setChannelsCount(channels.filter((c) => c.isEnabled).length)
        setArtifactsCount(artifacts.length)
        setPublicArtifactsCount(artifacts.filter((a) => a.isPublic).length)
        setRecentExecs(execs.slice(0, 6))
      })
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Visão Geral</h1>
          <p className="text-sm text-muted-foreground">
            Estado atual da plataforma Trigger Ops — orquestração de agentes e gatilhos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href="/api/docs" target="_blank" rel="noreferrer" />}
          >
            <ExternalLink className="mr-2 size-4 text-sky-600 dark:text-sky-400" />
            Swagger API
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/automations')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Automações Ativas</CardTitle>
            <FileCode2 className="size-4 text-violet-600 dark:text-violet-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{automationsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Prontas para execução</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/credentials')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Credenciais no Hub</CardTitle>
            <KeyRound className="size-4 text-amber-600 dark:text-amber-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{credsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Criptografadas (AES-256-GCM)</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/repositories')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Repositórios</CardTitle>
            <FolderGit2 className="size-4 text-orange-600 dark:text-orange-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{reposCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {reposCount > 0 ? `${formatBytes(reposDiskBytes)} em disco` : 'Clonados no container'}
            </p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/providers')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Provedores de IA</CardTitle>
            <Bot className="size-4 text-indigo-600 dark:text-indigo-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{providersCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Autenticados no host</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/channels')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Canais Ativos</CardTitle>
            <MessageSquare className="size-4 text-cyan-600 dark:text-cyan-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{channelsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Destinos de notificação</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/executions')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Execuções Recentes</CardTitle>
            <History className="size-4 text-emerald-600 dark:text-emerald-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{recentExecs.length}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Últimas execuções registradas</p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:bg-muted/30"
          onClick={() => navigate('/artifacts')}
        >
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Artefatos</CardTitle>
            <FileText className="size-4 text-fuchsia-600 dark:text-fuchsia-400" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-7 w-12" />
            ) : (
              <div className="text-2xl font-semibold">{artifactsCount}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {artifactsCount > 0
                ? `${publicArtifactsCount} público(s) · ${artifactsCount - publicArtifactsCount} privado(s)`
                : 'Documentos Markdown gerados'}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Últimas Execuções</CardTitle>
            <CardDescription>
              Acompanhe execuções manuais, agendadas e via webhook em tempo real.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link to="/executions" />}
          >
            Ver histórico completo
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Automação</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Gatilho</TableHead>
                <TableHead>Data</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={4}>
                    <LoadingState compact />
                  </TableCell>
                </TableRow>
              ) : recentExecs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                    Nenhuma execução realizada ainda.
                  </TableCell>
                </TableRow>
              ) : (
                recentExecs.map((ex) => (
                  <TableRow
                    key={ex.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => navigate(`/executions/${ex.id}`)}
                  >
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <History className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{ex.automationName}</span>
                      </div>
                    </TableCell>
                    <TableCell>{renderStatusBadge(ex.status)}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{ex.triggerType}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(ex.createdAt).toLocaleString('pt-BR')}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
