import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ExternalLink,
  LayoutGrid,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import {
  ChannelIntegrationIcon,
  getChannelCatalogMeta,
} from '@/lib/channel-catalog'
import { matchesSearchQuery } from '@/lib/list-filters'
import type { ChannelTypeSchema, NotificationChannelType } from '@/lib/api'

interface ChannelCatalogDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  schemas: ChannelTypeSchema[]
  selectedType?: NotificationChannelType | null
  onSelectType: (type: NotificationChannelType) => void
}

export function ChannelCatalogDialog({
  open,
  onOpenChange,
  schemas,
  selectedType = null,
  onSelectType,
}: ChannelCatalogDialogProps) {
  const [query, setQuery] = useState('')
  const searchInputId = useId()
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus()
    }, 40)
    return () => window.clearTimeout(timer)
  }, [open])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setQuery('')
    }
    onOpenChange(nextOpen)
  }

  const handleSelect = (type: NotificationChannelType) => {
    setQuery('')
    onSelectType(type)
  }

  const catalogItems = useMemo(() => {
    return schemas.map((schema) => ({
      schema,
      meta: getChannelCatalogMeta(schema.type, schema),
    }))
  }, [schemas])

  const filteredItems = useMemo(() => {
    if (!query.trim()) return catalogItems
    return catalogItems.filter(({ schema, meta }) =>
      matchesSearchQuery(
        query,
        schema.label,
        schema.type,
        schema.description,
        meta.category,
        meta.summary,
        ...meta.keywords,
      ),
    )
  }, [catalogItems, query])

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <div className="space-y-4 border-b bg-background px-6 pt-5 pb-4">
          <DialogHeader className="pr-8">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LayoutGrid className="size-4" aria-hidden="true" />
              </span>
              <div>
                <DialogTitle className="text-lg">Catálogo de Canais</DialogTitle>
                <DialogDescription className="mt-0.5">
                  Escolha o destino de notificação que deseja configurar para receber relatórios e alertas das execuções.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Label htmlFor={searchInputId} className="sr-only">
                Buscar canal por nome, serviço ou protocolo
              </Label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={searchInputRef}
                id={searchInputId}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar canal (ex: Teams, Webhook, E-mail, SMTP, HTTP)..."
                className="pl-9 pr-9"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    searchInputRef.current?.focus()
                  }}
                  aria-label="Limpar busca"
                  className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <p
              aria-live="polite"
              className="shrink-0 text-xs text-muted-foreground sm:text-right"
            >
              {query.trim()
                ? `${filteredItems.length} de ${catalogItems.length} canais`
                : `${catalogItems.length} canais disponíveis`}
            </p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-muted/20 px-6 py-12 text-center">
              <Search className="mb-3 size-8 text-muted-foreground/60" aria-hidden="true" />
              <p className="text-sm font-medium">Nenhum canal encontrado</p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                Não encontramos canais correspondentes a &quot;{query}&quot;. Tente outro termo ou limpe a busca para ver todas as opções.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setQuery('')
                  searchInputRef.current?.focus()
                }}
              >
                Limpar busca
              </Button>
            </div>
          ) : (
            <ul
              role="list"
              className="grid list-none grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {filteredItems.map(({ schema, meta }) => {
                const isCurrent = selectedType === schema.type
                return (
                  <li key={schema.type} className="flex">
                    <div
                      className={`group relative flex w-full flex-col justify-between rounded-xl border bg-card p-4 text-left transition-all duration-150 hover:border-primary/50 hover:bg-accent/30 hover:shadow-sm focus-within:ring-2 focus-within:ring-ring/60 ${
                        isCurrent
                          ? 'border-primary/60 ring-1 ring-primary/30'
                          : 'border-border'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <ChannelIntegrationIcon
                            type={schema.type}
                            className="size-6"
                            wrapperClassName="size-11 rounded-xl"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isCurrent && (
                              <Badge variant="default" className="text-[10px]">
                                Selecionado
                              </Badge>
                            )}
                            <Badge variant="secondary" className="text-[11px] font-normal">
                              {meta.category}
                            </Badge>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <h3 className="text-sm font-semibold tracking-tight text-card-foreground">
                            <button
                              type="button"
                              onClick={() => handleSelect(schema.type)}
                              className="text-left outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:underline"
                            >
                              {schema.label}
                            </button>
                          </h3>
                          <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                            {meta.summary}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                        {meta.docsUrl ? (
                          <a
                            href={meta.docsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${meta.docsLabel || 'Documentação'} de ${schema.label} (abre em nova aba)`}
                            className="relative z-10 inline-flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            <span>{meta.docsLabel || 'Documentação'}</span>
                            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                            <span>{meta.nativeTag || 'Nativo'}</span>
                          </span>
                        )}

                        <span
                          aria-hidden="true"
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary/80 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary"
                        >
                          Selecionar
                          <ArrowRight className="size-3.5" />
                        </span>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <DialogFooter className="mx-0 mb-0 rounded-b-xl px-6 py-3.5">
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cancelar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
