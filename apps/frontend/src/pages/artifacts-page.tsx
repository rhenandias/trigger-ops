import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Lock,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import {
  ArtifactContentViewer,
  ArtifactFormatIcon,
  formatArtifactBytes,
  getArtifactExtension,
  triggerArtifactDownload,
} from '@/components/artifact-content-viewer'
import { BulkDeleteActionsMenu } from '@/components/bulk-actions-menu'
import {
  DataListToolbar,
  type FilterFieldDefinition,
} from '@/components/data-list-toolbar'
import { hasActiveFilters } from '@/lib/list-filters'
import { LoadingState } from '@/components/loading-state'
import { TablePaginationBar } from '@/components/table-pagination-bar'
import { toastError, toastSuccess } from '@/components/ui/toast'
import { ViewModeToggle, useViewMode } from '@/components/view-mode-toggle'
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
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/contexts/auth-context'
import { usePersistedListFilters } from '@/contexts/list-state-context'
import { useRowSelection } from '@/hooks/use-row-selection'
import {
  api,
  type ArtifactDetail,
  type ArtifactSummary,
  type AutomationItem,
} from '@/lib/api'

export function ArtifactsPage() {
  const { user } = useAuth()
  const canEdit = user?.role === 'ADMIN' || user?.role === 'OPERATOR'

  const [viewMode, setViewMode] = useViewMode('artifacts', 'table')
  const [items, setItems] = useState<ArtifactSummary[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [automations, setAutomations] = useState<AutomationItem[]>([])
  const [loading, setLoading] = useState(true)
  const {
    search,
    setSearch,
    filterValues,
    setFilterValues,
    page,
    setPage,
    perPage,
    setPerPage,
    buildDetailNavState,
  } = usePersistedListFilters('artifacts')
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [copiedContent, setCopiedContent] = useState(false)

  const visibleIds = useMemo(() => items.map((item) => item.id), [items])
  const {
    selectedIds,
    selectedCount,
    isSelected,
    toggleOne,
    toggleAllVisible,
    allVisibleSelected,
    someVisibleSelected,
    removeSelected,
    removeManySelected,
    clearSelection,
  } = useRowSelection(visibleIds, 'artifacts')

  const [viewerOpen, setViewerOpen] = useState(false)
  const [viewerLoading, setViewerLoading] = useState(false)
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactDetail | null>(null)

  const filterDefinitions = useMemo<FilterFieldDefinition[]>(
    () => [
      {
        key: 'extension',
        label: 'Formato',
        allLabel: 'Todos os formatos',
        options: [
          { value: '.md', label: 'Markdown (.md)' },
          { value: '.csv', label: 'Tabela CSV (.csv)' },
          { value: '.tsv', label: 'Tabela TSV (.tsv)' },
          { value: '.json', label: 'JSON (.json)' },
          { value: '.jsonl', label: 'JSON Lines (.jsonl)' },
          { value: '.sql', label: 'SQL (.sql)' },
          { value: '.txt', label: 'Texto (.txt)' },
          { value: '.xlsx', label: 'Excel (.xlsx)' },
          { value: '.pdf', label: 'PDF (.pdf)' },
          { value: '.zip', label: 'ZIP (.zip)' },
        ],
      },
      {
        key: 'visibility',
        label: 'Visibilidade',
        allLabel: 'Qualquer visibilidade',
        options: [
          { value: 'PUBLIC', label: 'Somente públicos' },
          { value: 'PRIVATE', label: 'Somente privados' },
        ],
      },
      {
        key: 'automationId',
        label: 'Automação',
        allLabel: 'Todas as automações',
        options: [
          { value: '__PLAYGROUND__', label: 'Playground (volátil)' },
          ...automations.map((auto) => ({
            value: auto.id,
            label: auto.name,
          })),
        ],
      },
    ],
    [automations],
  )

  const loadData = async () => {
    setLoading(true)
    try {
      const visibilityFilter = filterValues.visibility
      const automationFilter = filterValues.automationId
      const extensionFilter = filterValues.extension
      const [artRes, autoList] = await Promise.all([
        api.listArtifacts({
          automationId: automationFilter || undefined,
          extension: extensionFilter || undefined,
          isPublic:
            visibilityFilter === 'PUBLIC'
              ? 'true'
              : visibilityFilter === 'PRIVATE'
                ? 'false'
                : undefined,
          search: search.trim() || undefined,
          page,
          perPage,
        }),
        automations.length === 0
          ? api
              .listAutomations({ perPage: 500 })
              .then((res) => res.items)
              .catch(() => [])
          : Promise.resolve(automations),
      ])
      setItems(artRes.items)
      setTotalItems(artRes.total)
      setTotalPages(artRes.totalPages)
      if (artRes.page !== page) {
        setPage(artRes.page)
      }
      if (automations.length === 0) setAutomations(autoList)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData()
    }, 150)
    return () => clearTimeout(timer)
  }, [filterValues, search, page, perPage])

  const handleTogglePublic = async (item: ArtifactSummary, nextPublic: boolean) => {
    setTogglingId(item.id)
    try {
      const updated = await api.updateArtifactVisibility(item.id, nextPublic)
      setItems((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, isPublic: updated.isPublic } : a)),
      )
      if (selectedArtifact?.id === item.id) {
        setSelectedArtifact(updated)
      }
    } finally {
      setTogglingId(null)
    }
  }

  const handleCopyPublicUrl = async (item: { id: string; publicUrl: string }) => {
    await navigator.clipboard.writeText(item.publicUrl)
    setCopiedId(item.id)
    setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000)
  }

  const handleCopyMarkdown = async () => {
    if (!selectedArtifact) return
    await navigator.clipboard.writeText(selectedArtifact.content)
    setCopiedContent(true)
    setTimeout(() => setCopiedContent(false), 2000)
  }

  const handleOpenViewer = async (id: string) => {
    setViewerOpen(true)
    setViewerLoading(true)
    setSelectedArtifact(null)
    setCopiedContent(false)
    try {
      const detail = await api.getArtifact(id)
      setSelectedArtifact(detail)
    } finally {
      setViewerLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    await api.deleteArtifact(id)
    removeSelected(id)
    if (selectedArtifact?.id === id) {
      setViewerOpen(false)
      setSelectedArtifact(null)
    }
    await loadData()
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    const targetIds = [...selectedIds]
    const results = await Promise.allSettled(
      targetIds.map((id) => api.deleteArtifact(id)),
    )
    const succeededIds = targetIds.filter(
      (_, idx) => results[idx].status === 'fulfilled',
    )
    const failedCount = targetIds.length - succeededIds.length

    if (succeededIds.length > 0) {
      const removedSet = new Set(succeededIds)
      removeManySelected(succeededIds)
      if (selectedArtifact && removedSet.has(selectedArtifact.id)) {
        setViewerOpen(false)
        setSelectedArtifact(null)
      }
      await loadData()
    }

    if (failedCount === 0) {
      toastSuccess(
        succeededIds.length === 1
          ? '1 artefato excluído com sucesso.'
          : `${succeededIds.length} artefatos excluídos com sucesso.`,
      )
    } else {
      toastError(
        `Não foi possível excluir ${failedCount} de ${targetIds.length} artefato(s).`,
      )
    }
  }

  const isFiltering = Boolean(search.trim() || hasActiveFilters(filterValues))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Artefatos</h1>
          <p className="text-sm text-muted-foreground">
            Relatórios, tabelas CSV, JSON e arquivos gerados pelas execuções dos agentes. Controle individualmente quais ficam disponíveis publicamente.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            <RefreshCw className={`mr-2 size-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
        </div>
      </div>

      <DataListToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar por título, arquivo, automação ou slug..."
        filters={filterDefinitions}
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        selectedCount={selectedCount}
        onClearSelection={clearSelection}
        toolbarActions={
          canEdit ? (
            <BulkDeleteActionsMenu
              selectedCount={selectedCount}
              singularLabel="artefato"
              pluralLabel="artefatos"
              gender="m"
              confirmDescription={
                selectedCount === 1
                  ? 'O artefato selecionado será removido e qualquer link público associado deixará de funcionar.'
                  : `Os ${selectedCount} artefatos selecionados serão removidos e quaisquer links públicos associados deixarão de funcionar.`
              }
              onConfirmDelete={handleBulkDelete}
            />
          ) : undefined
        }
      />

      {viewMode === 'table' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Artefatos gerados</CardTitle>
            <CardDescription>
              Clique em um artefato para pré-visualizar o conteúdo ou faça o download direto do arquivo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allVisibleSelected}
                      indeterminate={someVisibleSelected}
                      onCheckedChange={() => toggleAllVisible()}
                      disabled={loading || items.length === 0}
                      aria-label="Selecionar todos os artefatos listados"
                    />
                  </TableHead>
                  <TableHead>Artefato</TableHead>
                  <TableHead>Automação / Execução</TableHead>
                  <TableHead>Tamanho</TableHead>
                  <TableHead>Criado em</TableHead>
                  <TableHead>Visibilidade</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <LoadingState compact />
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      {isFiltering
                        ? 'Nenhum artefato encontrado para a busca ou filtros aplicados.'
                        : 'Nenhum artefato encontrado.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item) => (
                    <TableRow
                      key={item.id}
                      data-state={isSelected(item.id) ? 'selected' : undefined}
                      className="cursor-pointer hover:bg-muted/40"
                      onClick={() => handleOpenViewer(item.id)}
                    >
                      <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected(item.id)}
                          onCheckedChange={(checked) => toggleOne(item.id, Boolean(checked))}
                          aria-label={`Selecionar artefato ${item.title}`}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2 font-medium text-foreground">
                          <ArtifactFormatIcon
                            filename={item.filename}
                            extension={item.extension}
                          />
                          <span className="truncate">{item.title}</span>
                          <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px]">
                            {getArtifactExtension(item.filename, item.extension)
                              .replace(/^\./, '')
                              .toUpperCase()}
                          </Badge>
                        </div>
                        <div className="mt-0.5 font-mono text-xs text-muted-foreground">
                          {item.filename}
                        </div>
                      </TableCell>

                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="text-sm font-medium">{item.automationName}</div>
                        <Link
                          to={`/executions/${item.executionId}?tab=artifacts`}
                          state={buildDetailNavState('/artifacts', 'Artefatos')}
                          className="font-mono text-xs text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
                        >
                          Execução {item.executionId.slice(0, 8)}
                        </Link>
                      </TableCell>

                      <TableCell className="text-xs text-muted-foreground">
                        {formatArtifactBytes(item.sizeBytes)}
                      </TableCell>

                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(item.createdAt).toLocaleString('pt-BR')}
                      </TableCell>

                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={item.isPublic}
                            disabled={!canEdit || togglingId === item.id}
                            onCheckedChange={(checked) => handleTogglePublic(item, checked)}
                            aria-label={`Alternar visibilidade pública de ${item.title}`}
                          />
                          {item.isPublic ? (
                            <Badge
                              variant="outline"
                              className="gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                            >
                              <Globe className="size-3" /> Público
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="gap-1">
                              <Lock className="size-3" /> Privado
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => handleOpenViewer(item.id)}
                            title="Visualizar artefato"
                          >
                            <Eye className="size-4" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() =>
                              triggerArtifactDownload(
                                api.getArtifactDownloadUrl(item.id),
                                item.filename,
                              )
                            }
                            title={`Baixar ${item.filename}`}
                          >
                            <Download className="size-4" />
                          </Button>

                          {item.isPublic && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => handleCopyPublicUrl(item)}
                                title="Copiar link público"
                              >
                                {copiedId === item.id ? (
                                  <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Copy className="size-4" />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                render={
                                  <a
                                    href={`/p/artifacts/${item.publicToken}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  />
                                }
                                title="Abrir página pública"
                              >
                                <ExternalLink className="size-4" />
                              </Button>
                            </>
                          )}

                          {canEdit && (
                            <AlertDialog>
                              <AlertDialogTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Excluir artefato"
                                    title="Excluir artefato"
                                  >
                                    <Trash2 className="size-4 text-destructive" />
                                  </Button>
                                }
                              />
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Remover artefato?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    O documento <strong>{item.title}</strong> ({item.filename}) será removido e qualquer link público associado deixará de funcionar.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleDelete(item.id)}>
                                    Remover
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            <TablePaginationBar
              total={totalItems}
              page={page}
              perPage={perPage}
              totalPages={totalPages}
              onPageChange={setPage}
              onPerPageChange={setPerPage}
              disabled={loading}
            />
          </CardContent>
        </Card>
      ) : loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <FileText className="mb-3 size-10 text-muted-foreground/50" />
            <p className="text-sm font-medium">
              {isFiltering
                ? 'Nenhum artefato encontrado para a busca ou filtros aplicados'
                : 'Nenhum artefato encontrado'}
            </p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Habilite a geração de artefatos em uma automação para que os agentes salvem documentos Markdown detalhados separadamente das notificações.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card
              key={item.id}
              className={`flex cursor-pointer flex-col justify-between transition-colors hover:bg-muted/30 ${
                isSelected(item.id) ? 'ring-2 ring-primary/40' : ''
              }`}
              onClick={() => handleOpenViewer(item.id)}
            >
              <CardHeader className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <div onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={isSelected(item.id)}
                        onCheckedChange={(checked) => toggleOne(item.id, Boolean(checked))}
                        aria-label={`Selecionar artefato ${item.title}`}
                      />
                    </div>
                    <ArtifactFormatIcon filename={item.filename} extension={item.extension} />
                    <CardTitle className="truncate text-base">{item.title}</CardTitle>
                  </div>
                  {item.isPublic ? (
                    <Badge
                      variant="outline"
                      className="shrink-0 gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                    >
                      <Globe className="size-3" /> Público
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="shrink-0 gap-1">
                      <Lock className="size-3" /> Privado
                    </Badge>
                  )}
                </div>
                <CardDescription className="truncate font-mono text-xs">
                  {item.filename}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-2.5 text-xs text-muted-foreground">
                {item.summary && (
                  <p className="line-clamp-2 text-foreground/80">{item.summary}</p>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {getArtifactExtension(item.filename, item.extension)
                      .replace(/^\./, '')
                      .toUpperCase()}
                  </Badge>
                  <Badge variant="outline" className="text-[11px]">
                    {item.automationName}
                  </Badge>
                  <Badge variant="secondary" className="text-[11px]">
                    {formatArtifactBytes(item.sizeBytes)}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>{new Date(item.createdAt).toLocaleString('pt-BR')}</span>
                  <Link
                    to={`/executions/${item.executionId}?tab=artifacts`}
                    state={buildDetailNavState('/artifacts', 'Artefatos')}
                    onClick={(e) => e.stopPropagation()}
                    className="font-mono underline-offset-4 hover:text-primary hover:underline"
                  >
                    Execução {item.executionId.slice(0, 8)}
                  </Link>
                </div>
              </CardContent>

              <CardFooter
                className="flex items-center justify-between gap-2 border-t pt-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2">
                  <Switch
                    checked={item.isPublic}
                    disabled={!canEdit || togglingId === item.id}
                    onCheckedChange={(checked) => handleTogglePublic(item, checked)}
                    aria-label={`Alternar visibilidade pública de ${item.title}`}
                  />
                  <span className="text-xs text-muted-foreground">Público</span>
                </div>

                <div className="flex items-center gap-1">
                  {item.isPublic && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleCopyPublicUrl(item)}
                        title="Copiar link público"
                      >
                        {copiedId === item.id ? (
                          <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="size-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        render={
                          <a
                            href={`/p/artifacts/${item.publicToken}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          />
                        }
                        title="Abrir página pública"
                      >
                        <ExternalLink className="size-4" />
                      </Button>
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() =>
                      triggerArtifactDownload(api.getArtifactDownloadUrl(item.id), item.filename)
                    }
                    title={`Baixar ${item.filename}`}
                  >
                    <Download className="size-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenViewer(item.id)}
                  >
                    <Eye className="mr-1.5 size-3.5" />
                    Ver
                  </Button>
                  {canEdit && (
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Excluir artefato"
                            title="Excluir artefato"
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remover artefato?</AlertDialogTitle>
                          <AlertDialogDescription>
                            O documento <strong>{item.title}</strong> ({item.filename}) será removido e qualquer link público associado deixará de funcionar.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(item.id)}>
                            Remover
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {viewMode !== 'table' && items.length > 0 && (
        <TablePaginationBar
          total={totalItems}
          page={page}
          perPage={perPage}
          totalPages={totalPages}
          onPageChange={setPage}
          onPerPageChange={setPerPage}
          disabled={loading}
        />
      )}

      {/* Modal de Leitura Rápida */}
      <Dialog open={viewerOpen} onOpenChange={setViewerOpen}>
        <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
          <DialogHeader className="shrink-0 border-b px-6 py-4 pr-12">
            <DialogTitle className="flex items-center gap-2 text-lg leading-snug">
              {selectedArtifact ? (
                <ArtifactFormatIcon
                  filename={selectedArtifact.filename}
                  extension={selectedArtifact.extension}
                />
              ) : (
                <FileText className="size-4 shrink-0 text-fuchsia-600 dark:text-fuchsia-400" />
              )}
              <span className="truncate">{selectedArtifact?.title || 'Artefato'}</span>
            </DialogTitle>
            {selectedArtifact && (
              <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="font-mono">{selectedArtifact.filename}</span>
                <span>•</span>
                <span>{selectedArtifact.automationName}</span>
                <span>•</span>
                <span>{formatArtifactBytes(selectedArtifact.sizeBytes)}</span>
                <span>•</span>
                <span>{new Date(selectedArtifact.createdAt).toLocaleString('pt-BR')}</span>
                <span>•</span>
                <Link
                  to={`/executions/${selectedArtifact.executionId}?tab=artifacts`}
                  state={buildDetailNavState('/artifacts', 'Artefatos')}
                  onClick={() => setViewerOpen(false)}
                  className="font-mono underline-offset-4 hover:text-primary hover:underline"
                >
                  Ver execução
                </Link>
              </DialogDescription>
            )}
          </DialogHeader>

          {viewerLoading || !selectedArtifact ? (
            <div className="p-6">
              <LoadingState compact />
            </div>
          ) : (
            <>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-6 py-2.5">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={selectedArtifact.isPublic}
                    disabled={!canEdit || togglingId === selectedArtifact.id}
                    onCheckedChange={(checked) =>
                      handleTogglePublic(selectedArtifact, checked)
                    }
                  />
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    {selectedArtifact.isPublic ? (
                      <>
                        <Globe className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        Disponível publicamente
                      </>
                    ) : (
                      <>
                        <Lock className="size-3.5 text-muted-foreground" />
                        Acesso restrito (privado)
                      </>
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedArtifact.isPublic && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopyPublicUrl(selectedArtifact)}
                      >
                        {copiedId === selectedArtifact.id ? (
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
                        variant="outline"
                        size="sm"
                        render={
                          <a
                            href={`/p/artifacts/${selectedArtifact.publicToken}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          />
                        }
                      >
                        <ExternalLink className="mr-1.5 size-3.5" />
                        Abrir público
                      </Button>
                    </>
                  )}
                  {!selectedArtifact.isBinary && (
                    <Button variant="outline" size="sm" onClick={handleCopyMarkdown}>
                      {copiedContent ? (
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
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      triggerArtifactDownload(
                        api.getArtifactDownloadUrl(selectedArtifact.id),
                        selectedArtifact.filename,
                      )
                    }
                  >
                    <Download className="mr-1.5 size-3.5" />
                    Baixar {getArtifactExtension(selectedArtifact.filename, selectedArtifact.extension)}
                  </Button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <ArtifactContentViewer
                  filename={selectedArtifact.filename}
                  extension={selectedArtifact.extension}
                  mimeType={selectedArtifact.mimeType}
                  content={selectedArtifact.content}
                  contentTruncated={selectedArtifact.contentTruncated}
                  isBinary={selectedArtifact.isBinary}
                  sizeBytes={selectedArtifact.sizeBytes}
                  downloadUrl={api.getArtifactDownloadUrl(selectedArtifact.id)}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
