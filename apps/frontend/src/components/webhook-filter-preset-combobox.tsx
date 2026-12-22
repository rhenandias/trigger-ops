import { useId, useMemo, useState } from 'react'
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  ChevronsUpDown,
  ListFilter,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { toastError, toastSuccess } from '@/components/ui/toast'
import { api, type WebhookFilterPresetItem } from '@/lib/api'
import { cn } from '@/lib/utils'

export const FALLBACK_WEBHOOK_FILTER_PRESETS: WebhookFilterPresetItem[] = [
  {
    id: 'builtin:uptime-kuma-down',
    title: 'Uptime Kuma (DOWN)',
    description: 'Aciona quando Uptime Kuma reporta indisponibilidade',
    path: 'heartbeat.status',
    equals: '0',
    isBuiltIn: true,
  },
  {
    id: 'builtin:github-actions-failure',
    title: 'GitHub Actions (Falha)',
    description: 'Aciona quando workflow do GitHub Actions falha',
    path: 'workflow_run.conclusion',
    equals: 'failure',
    isBuiltIn: true,
  },
]

interface WebhookFilterPresetComboboxProps {
  presets: WebhookFilterPresetItem[]
  onPresetsChange: (nextPresets: WebhookFilterPresetItem[]) => void
  currentPath: string
  currentEquals: string
  onApply: (path: string, equals: string) => void
  disabled?: boolean
}

export function WebhookFilterPresetCombobox({
  presets,
  onPresetsChange,
  currentPath,
  currentEquals,
  onApply,
  disabled = false,
}: WebhookFilterPresetComboboxProps) {
  const baseId = useId()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'list' | 'create'>('list')
  const [search, setSearch] = useState('')

  // Estado do formulário inline de criação de novo filtro recorrente
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newPath, setNewPath] = useState('')
  const [newEquals, setNewEquals] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [savingPreset, setSavingPreset] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const effectivePresets = presets.length > 0 ? presets : FALLBACK_WEBHOOK_FILTER_PRESETS
  const trimmedPath = currentPath.trim()
  const trimmedEquals = currentEquals.trim()
  const hasFilterFilled = Boolean(trimmedPath || trimmedEquals)

  const activePreset = useMemo(() => {
    if (!trimmedPath || trimmedEquals === '') return null
    return (
      effectivePresets.find(
        (item) => item.path.trim() === trimmedPath && item.equals.trim() === trimmedEquals,
      ) ?? null
    )
  }, [effectivePresets, trimmedPath, trimmedEquals])

  const trimmedSearch = search.trim()

  const filteredPresets = useMemo(() => {
    if (!trimmedSearch) return effectivePresets
    const needle = trimmedSearch.toLowerCase()
    return effectivePresets.filter(
      (item) =>
        item.title.toLowerCase().includes(needle) ||
        item.description.toLowerCase().includes(needle) ||
        item.path.toLowerCase().includes(needle) ||
        item.equals.toLowerCase().includes(needle),
    )
  }, [effectivePresets, trimmedSearch])

  const exactTitleExists = useMemo(() => {
    if (!trimmedSearch) return false
    const needle = trimmedSearch.toLowerCase()
    return effectivePresets.some((item) => item.title.trim().toLowerCase() === needle)
  }, [effectivePresets, trimmedSearch])

  const resetPopoverState = () => {
    setMode('list')
    setSearch('')
    setFormError(null)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) {
      resetPopoverState()
    }
  }

  const openCreateView = (suggestedTitle = '') => {
    setNewTitle(suggestedTitle)
    setNewDescription('')
    setNewPath(trimmedPath)
    setNewEquals(trimmedEquals)
    setFormError(null)
    setMode('create')
    if (!open) {
      setOpen(true)
    }
  }

  const handleSelectPreset = (preset: WebhookFilterPresetItem) => {
    onApply(preset.path, preset.equals)
    handleOpenChange(false)
  }

  const handleSaveCustomPreset = async () => {
    const title = newTitle.trim()
    const description = newDescription.trim()
    const path = newPath.trim()
    const equals = newEquals.trim()

    if (title.length < 2) {
      setFormError('Informe um título com pelo menos 2 caracteres.')
      return
    }
    if (!path) {
      setFormError('Informe o caminho JSON do evento.')
      return
    }
    if (equals === '') {
      setFormError('Informe o valor esperado para comparação.')
      return
    }

    setFormError(null)
    setSavingPreset(true)
    try {
      const res = await api.createWebhookFilterPreset({
        title,
        description: description || undefined,
        path,
        equals,
      })
      onPresetsChange(res.items)
      onApply(res.preset.path, res.preset.equals)
      toastSuccess(`Filtro "${res.preset.title}" salvo e aplicado.`)
      handleOpenChange(false)
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Não foi possível salvar o filtro personalizado.',
      )
    } finally {
      setSavingPreset(false)
    }
  }

  const handleDeleteCustomPreset = async (
    e: React.MouseEvent,
    preset: WebhookFilterPresetItem,
  ) => {
    e.stopPropagation()
    if (preset.isBuiltIn || deletingId) return
    setDeletingId(preset.id)
    try {
      const res = await api.deleteWebhookFilterPreset(preset.id)
      onPresetsChange(res.items)
      toastSuccess(`Filtro "${preset.title}" removido do catálogo.`)
    } catch (err) {
      toastError(
        err instanceof Error ? err.message : 'Não foi possível remover o filtro personalizado.',
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              role="combobox"
              aria-expanded={open}
              disabled={disabled}
              className="h-7 max-w-64 justify-between gap-1.5 bg-background px-2.5 text-xs font-normal"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <ListFilter className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className={cn('truncate', !activePreset && 'text-muted-foreground')}>
                  {activePreset ? activePreset.title : 'Filtros pré-definidos...'}
                </span>
              </span>
              <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
            </Button>
          }
        />

        <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-2.5">
          {mode === 'list' ? (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                <Input
                  placeholder="Buscar filtro por nome, descrição ou campo..."
                  value={search}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      if (filteredPresets.length > 0) {
                        handleSelectPreset(filteredPresets[0])
                      } else if (trimmedSearch && !exactTitleExists) {
                        openCreateView(trimmedSearch)
                      }
                    }
                  }}
                  className="h-8 pl-8 text-xs"
                  autoFocus
                />
              </div>

              <div className="max-h-60 space-y-1 overflow-y-auto pr-0.5">
                {filteredPresets.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Catálogo de filtros determinísticos"
                    className="space-y-1"
                  >
                    {filteredPresets.map((preset) => {
                      const isSelected = activePreset?.id === preset.id
                      return (
                        <div
                          key={preset.id}
                          role="option"
                          aria-selected={isSelected}
                          tabIndex={0}
                          onClick={() => handleSelectPreset(preset)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              handleSelectPreset(preset)
                            }
                          }}
                          className={cn(
                            'group flex w-full cursor-pointer items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                            isSelected && 'bg-accent/60',
                          )}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-medium">{preset.title}</span>
                              {!preset.isBuiltIn && (
                                <Badge
                                  variant="outline"
                                  className="h-4 px-1 text-[9px] font-normal text-muted-foreground"
                                >
                                  Salvo
                                </Badge>
                              )}
                            </div>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {preset.description}
                            </p>
                            <p className="truncate font-mono text-[10px] text-muted-foreground/80">
                              {preset.path} = {preset.equals}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1 pt-0.5">
                            {isSelected && <Check className="size-3.5 text-primary" />}
                            {!preset.isBuiltIn && (
                              <button
                                type="button"
                                onClick={(e) => handleDeleteCustomPreset(e, preset)}
                                disabled={deletingId === preset.id}
                                aria-label={`Remover filtro ${preset.title}`}
                                title="Remover filtro salvo"
                                className="inline-flex size-6 items-center justify-center rounded text-muted-foreground opacity-70 transition-colors hover:bg-destructive/10 hover:text-destructive hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                              >
                                {deletingId === preset.id ? (
                                  <Loader2 className="size-3 animate-spin" />
                                ) : (
                                  <Trash2 className="size-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {filteredPresets.length === 0 && !trimmedSearch && (
                  <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                    Nenhum filtro cadastrado ainda.
                  </p>
                )}

                {filteredPresets.length === 0 && trimmedSearch && (
                  <p className="px-2 py-2 text-center text-xs text-muted-foreground">
                    Nenhum modelo encontrado para &ldquo;{trimmedSearch}&rdquo;.
                  </p>
                )}

                {trimmedSearch && !exactTitleExists && (
                  <button
                    type="button"
                    onClick={() => openCreateView(trimmedSearch)}
                    className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2.5 py-1.5 text-left text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                  >
                    <Plus className="size-3.5 shrink-0" />
                    <span className="truncate">
                      Criar filtro &ldquo;{trimmedSearch}&rdquo;
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openCreateView(trimmedSearch && !exactTitleExists ? trimmedSearch : '')}
                  className="h-7 px-2 text-xs text-primary hover:text-primary"
                >
                  <Plus className="mr-1 size-3.5" />
                  Novo filtro personalizado
                </Button>
                {hasFilterFilled && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      onApply('', '')
                      handleOpenChange(false)
                    }}
                    className="h-7 px-2 text-xs text-muted-foreground"
                  >
                    Limpar
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 border-b pb-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setFormError(null)
                    setMode('list')
                  }}
                  aria-label="Voltar para a lista de filtros"
                  className="size-6"
                >
                  <ArrowLeft className="size-3.5" />
                </Button>
                <span className="text-xs font-medium">Novo filtro pré-definido</span>
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <Label htmlFor={`${baseId}-title`} className="text-[11px]">
                    Título <span aria-hidden="true" className="text-destructive">*</span>
                  </Label>
                  <Input
                    id={`${baseId}-title`}
                    placeholder="Ex: GitLab Pipeline (Falha)"
                    value={newTitle}
                    onChange={(e) => {
                      setNewTitle(e.target.value)
                      if (formError) setFormError(null)
                    }}
                    className="h-8 text-xs"
                    autoFocus
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor={`${baseId}-desc`} className="text-[11px]">
                    Descrição curta (opcional)
                  </Label>
                  <Input
                    id={`${baseId}-desc`}
                    placeholder="Ex: Aciona quando pipeline do GitLab falha"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor={`${baseId}-path`} className="text-[11px]">
                      Caminho JSON <span aria-hidden="true" className="text-destructive">*</span>
                    </Label>
                    <Input
                      id={`${baseId}-path`}
                      placeholder="Ex: object_attributes.status"
                      value={newPath}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => {
                        setNewPath(e.target.value)
                        if (formError) setFormError(null)
                      }}
                      className="h-8 font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`${baseId}-equals`} className="text-[11px]">
                      Valor esperado <span aria-hidden="true" className="text-destructive">*</span>
                    </Label>
                    <Input
                      id={`${baseId}-equals`}
                      placeholder="Ex: failed"
                      value={newEquals}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => {
                        setNewEquals(e.target.value)
                        if (formError) setFormError(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          void handleSaveCustomPreset()
                        }
                      }}
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                </div>

                {formError && (
                  <p role="alert" className="text-[11px] text-destructive">
                    {formError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-1.5 border-t pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={savingPreset}
                  onClick={() => {
                    setFormError(null)
                    setMode('list')
                  }}
                  className="h-7 px-2.5 text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={savingPreset}
                  onClick={() => void handleSaveCustomPreset()}
                  className="h-7 px-2.5 text-xs"
                >
                  {savingPreset ? (
                    <>
                      <Loader2 className="mr-1.5 size-3 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    'Salvar e aplicar'
                  )}
                </Button>
              </div>
            </div>
          )}
        </PopoverContent>
      </Popover>

      {trimmedPath && trimmedEquals !== '' && !activePreset && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => openCreateView('')}
          title="Salvar este filtro para reutilizar em outras automações"
          className="h-7 gap-1 bg-background px-2 text-[11px] font-normal"
        >
          <BookmarkPlus className="size-3.5 text-primary" />
          Salvar filtro
        </Button>
      )}

      {hasFilterFilled && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onApply('', '')}
          className="h-7 gap-1 bg-background px-2 text-[11px] font-normal text-muted-foreground"
        >
          <X className="size-3" />
          Limpar
        </Button>
      )}
    </div>
  )
}
