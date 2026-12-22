import { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export interface TablePaginationBarProps {
  total: number
  page: number
  perPage: number
  totalPages?: number
  onPageChange: (nextPage: number) => void
  onPerPageChange: (nextPerPage: number) => void
  disabled?: boolean
  maxPerPage?: number
  className?: string
}

export function TablePaginationBar({
  total,
  page,
  perPage,
  totalPages,
  onPageChange,
  onPerPageChange,
  disabled = false,
  maxPerPage = 1000,
  className,
}: TablePaginationBarProps) {
  const safeTotal = Math.max(0, total)
  const safePerPage = Math.max(1, perPage || 100)
  const computedTotalPages =
    totalPages !== undefined && totalPages >= 1
      ? totalPages
      : Math.max(1, Math.ceil(safeTotal / safePerPage))
  const effectivePage = Math.min(Math.max(1, page || 1), computedTotalPages)

  const [perPageDraft, setPerPageDraft] = useState<string | null>(null)
  const [pageDraft, setPageDraft] = useState<string | null>(null)

  const commitPerPage = () => {
    if (perPageDraft === null) return
    const parsed = parseInt(perPageDraft.trim(), 10)
    setPerPageDraft(null)
    if (!Number.isFinite(parsed) || parsed < 1) {
      return
    }
    const clamped = Math.min(maxPerPage, Math.max(1, parsed))
    if (clamped !== safePerPage) {
      onPerPageChange(clamped)
    }
  }

  const commitPage = () => {
    if (pageDraft === null) return
    const parsed = parseInt(pageDraft.trim(), 10)
    setPageDraft(null)
    if (!Number.isFinite(parsed) || parsed < 1) {
      return
    }
    const clamped = Math.min(computedTotalPages, Math.max(1, parsed))
    if (clamped !== effectivePage) {
      onPageChange(clamped)
    }
  }

  const canGoPrev = !disabled && effectivePage > 1
  const canGoNext = !disabled && effectivePage < computedTotalPages

  return (
    <nav
      aria-label="Paginação da tabela"
      className={cn(
        'mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5 text-xs text-muted-foreground',
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <span>Mostrar</span>
        <Input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={perPageDraft ?? String(safePerPage)}
          disabled={disabled}
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label="Quantidade de registros por página"
          onChange={(e) => setPerPageDraft(e.target.value.replace(/[^\d]/g, ''))}
          onBlur={commitPerPage}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              commitPerPage()
            } else if (e.key === 'Escape') {
              setPerPageDraft(null)
            }
          }}
          className="h-8 w-16 bg-background px-2 text-center text-xs font-medium text-foreground tabular-nums md:text-xs"
        />
        <span>
          de{' '}
          <span className="font-medium text-foreground tabular-nums">
            {safeTotal.toLocaleString('pt-BR')}
          </span>{' '}
          {safeTotal === 1 ? 'item' : 'itens'}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={!canGoPrev}
                onClick={() => onPageChange(1)}
                aria-label="Primeira página"
              >
                <ChevronsLeft className="size-4" aria-hidden="true" />
              </Button>
            }
          />
          <TooltipContent>Primeira página</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={!canGoPrev}
                onClick={() => onPageChange(Math.max(1, effectivePage - 1))}
                aria-label="Página anterior"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
            }
          />
          <TooltipContent>Página anterior</TooltipContent>
        </Tooltip>

        <div className="mx-1 flex items-center gap-1.5">
          <span>Página</span>
          <Input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={pageDraft ?? String(effectivePage)}
            disabled={disabled}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Página atual"
            onChange={(e) => setPageDraft(e.target.value.replace(/[^\d]/g, ''))}
            onBlur={commitPage}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                commitPage()
              } else if (e.key === 'Escape') {
                setPageDraft(null)
              }
            }}
            className="h-8 w-14 bg-background px-2 text-center text-xs font-medium text-foreground tabular-nums md:text-xs"
          />
          <span>
            de{' '}
            <span className="font-medium text-foreground tabular-nums">
              {computedTotalPages.toLocaleString('pt-BR')}
            </span>
          </span>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={!canGoNext}
                onClick={() => onPageChange(Math.min(computedTotalPages, effectivePage + 1))}
                aria-label="Próxima página"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            }
          />
          <TooltipContent>Próxima página</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={!canGoNext}
                onClick={() => onPageChange(computedTotalPages)}
                aria-label="Última página"
              >
                <ChevronsRight className="size-4" aria-hidden="true" />
              </Button>
            }
          />
          <TooltipContent>Última página</TooltipContent>
        </Tooltip>
      </div>
    </nav>
  )
}
