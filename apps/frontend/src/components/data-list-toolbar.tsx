import { useId, useMemo, useState, type ReactNode } from 'react'
import { Filter, Search, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  parseMultiFilterValue,
  serializeMultiFilterValue,
  type FilterFieldDefinition,
  type FilterOption,
} from '@/lib/list-filters'
import { cn } from '@/lib/utils'

export type { FilterFieldDefinition, FilterOption } from '@/lib/list-filters'

export interface DataListToolbarProps {
  searchValue: string
  onSearchChange: (value: string) => void
  searchPlaceholder?: string
  searchAriaLabel?: string
  filters?: FilterFieldDefinition[]
  filterValues?: Record<string, string>
  onFilterValuesChange?: (nextValues: Record<string, string>) => void
  filterTitle?: string
  filterDescription?: string
  selectedCount?: number
  onClearSelection?: () => void
  toolbarActions?: ReactNode
  className?: string
}

export function SelectionCountBadge({
  selectedCount,
  onClearSelection,
}: {
  selectedCount: number
  onClearSelection: () => void
}) {
  if (selectedCount <= 0) return null
  return (
    <Badge
      variant="outline"
      className="h-7 gap-1.5 bg-background px-2.5 text-xs font-normal"
    >
      <button
        type="button"
        onClick={onClearSelection}
        aria-label="Remover seleções"
        className="-ml-1 inline-flex size-4 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-3" aria-hidden="true" />
      </button>
      <span className="font-medium text-foreground">
        {selectedCount} {selectedCount === 1 ? 'selecionado' : 'selecionados'}
      </span>
    </Badge>
  )
}

function MultiSelectFilterField({
  id,
  field,
  selectedValues,
  onChange,
}: {
  id: string
  field: FilterFieldDefinition
  selectedValues: string[]
  onChange: (nextValues: string[]) => void
}) {
  const anchor = useComboboxAnchor()
  const selectedOptions = useMemo(
    () =>
      selectedValues
        .map((val) => field.options.find((opt) => opt.value === val))
        .filter((opt): opt is FilterOption => Boolean(opt)),
    [field.options, selectedValues],
  )

  return (
    <Combobox
      multiple
      autoHighlight
      items={field.options}
      value={selectedOptions}
      isItemEqualToValue={(item, selected) => item.value === selected.value}
      onValueChange={(next) => onChange(next.map((opt) => opt.value))}
    >
      <ComboboxChips ref={anchor} className="w-full">
        <ComboboxValue>
          {(values: FilterOption[]) => (
            <>
              {values.map((opt) => (
                <ComboboxChip key={opt.value}>{opt.label}</ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={id}
                placeholder={
                  values.length === 0
                    ? field.allLabel
                    : values.length < field.options.length
                      ? (field.placeholder ?? 'Adicionar...')
                      : ''
                }
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>Nenhuma opção encontrada.</ComboboxEmpty>
        <ComboboxList>
          {(item: FilterOption) => (
            <ComboboxItem key={item.value} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

export function DataListToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Buscar por nome ou slug...',
  searchAriaLabel,
  filters = [],
  filterValues = {},
  onFilterValuesChange,
  filterTitle = 'Filtros',
  filterDescription,
  selectedCount = 0,
  onClearSelection,
  toolbarActions,
  className,
}: DataListToolbarProps) {
  const idPrefix = useId()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [draftValues, setDraftValues] = useState<Record<string, string>>({})

  const showFilters = filters.length > 0 && Boolean(onFilterValuesChange)

  const activeBadges = useMemo(() => {
    if (!showFilters) return []
    return filters.flatMap((field) => {
      const rawVal = filterValues[field.key]
      if (!rawVal || rawVal === 'ALL') return []
      if (field.multiple) {
        return parseMultiFilterValue(rawVal).map((val) => ({
          id: `${field.key}:${val}`,
          key: field.key,
          fieldLabel: field.label,
          value: val,
          optionLabel: field.options.find((opt) => opt.value === val)?.label ?? val,
          multiple: true,
        }))
      }
      const optionLabel = field.options.find((opt) => opt.value === rawVal)?.label ?? rawVal
      return [
        {
          id: field.key,
          key: field.key,
          fieldLabel: field.label,
          value: rawVal,
          optionLabel,
          multiple: false,
        },
      ]
    })
  }, [filters, filterValues, showFilters])

  const handleOpenSheet = () => {
    const initialDraft: Record<string, string> = {}
    for (const field of filters) {
      initialDraft[field.key] = field.multiple
        ? (filterValues[field.key] ?? '')
        : (filterValues[field.key] || 'ALL')
    }
    setDraftValues(initialDraft)
    setSheetOpen(true)
  }

  const handleApply = () => {
    if (!onFilterValuesChange) return
    const next: Record<string, string> = {}
    for (const field of filters) {
      const val = draftValues[field.key]
      if (field.multiple) {
        const parsed = parseMultiFilterValue(val)
        if (parsed.length > 0) {
          next[field.key] = serializeMultiFilterValue(parsed)
        }
      } else if (val && val !== 'ALL') {
        next[field.key] = val
      }
    }
    onFilterValuesChange(next)
    setSheetOpen(false)
  }

  const handleClearAll = () => {
    if (!onFilterValuesChange) return
    const clearedDraft: Record<string, string> = {}
    for (const field of filters) {
      clearedDraft[field.key] = field.multiple ? '' : 'ALL'
    }
    setDraftValues(clearedDraft)
    onFilterValuesChange({})
    setSheetOpen(false)
  }

  const handleCancel = () => {
    setSheetOpen(false)
  }

  const handleRemoveBadge = (key: string, valueToRemove?: string, isMultiple?: boolean) => {
    if (!onFilterValuesChange) return
    const next = { ...filterValues }
    if (isMultiple && valueToRemove) {
      const remaining = parseMultiFilterValue(next[key]).filter((v) => v !== valueToRemove)
      if (remaining.length > 0) {
        next[key] = serializeMultiFilterValue(remaining)
      } else {
        delete next[key]
      }
    } else {
      delete next[key]
    }
    onFilterValuesChange(next)
  }

  return (
    <>
      <search
        className={cn(
          'flex flex-wrap items-center justify-between gap-3',
          className,
        )}
      >
        {(showFilters || (selectedCount > 0 && Boolean(onClearSelection))) && (
          <div className="flex flex-wrap items-center gap-2">
            {showFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenSheet}
                className="gap-1.5"
              >
                <Filter className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>Filtros</span>
                {activeBadges.length > 0 && (
                  <Badge
                    variant="secondary"
                    className="ml-0.5 h-4 min-w-4 px-1 text-[10px]"
                  >
                    {activeBadges.length}
                  </Badge>
                )}
              </Button>
            )}

            {selectedCount > 0 && onClearSelection && (
              <SelectionCountBadge
                selectedCount={selectedCount}
                onClearSelection={onClearSelection}
              />
            )}

            {activeBadges.map((badge) => (
              <Badge
                key={badge.id}
                variant="outline"
                className="h-7 gap-1.5 bg-background px-2.5 text-xs font-normal"
              >
                <button
                  type="button"
                  onClick={() => handleRemoveBadge(badge.key, badge.value, badge.multiple)}
                  aria-label={`Remover filtro ${badge.fieldLabel}: ${badge.optionLabel}`}
                  className="-ml-1 inline-flex size-4 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
                <span>
                  <span className="text-muted-foreground">{badge.fieldLabel}:</span>{' '}
                  <span className="font-medium text-foreground">{badge.optionLabel}</span>
                </span>
              </Badge>
            ))}
          </div>
        )}

        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          {toolbarActions}

          <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-initial md:w-80">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchAriaLabel || searchPlaceholder}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className={cn(
                'pl-8 [&::-webkit-search-cancel-button]:hidden',
                searchValue ? 'pr-8' : '',
              )}
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpar busca"
                className="absolute top-1/2 right-2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </search>

      {showFilters && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="right" className="flex flex-col gap-0 p-0 sm:max-w-sm">
            <SheetHeader className="border-b px-5 py-4 pr-12">
              <SheetTitle>{filterTitle}</SheetTitle>
              <SheetDescription className={filterDescription ? undefined : 'sr-only'}>
                {filterDescription ||
                  'Selecione os filtros desejados e clique em Aplicar para atualizar a listagem.'}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
              {filters.map((field) => {
                const fieldId = `filter-${idPrefix}-${field.key}`

                if (field.multiple) {
                  const selectedValues = parseMultiFilterValue(draftValues[field.key])
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <Label htmlFor={fieldId}>{field.label}</Label>
                      <MultiSelectFilterField
                        id={fieldId}
                        field={field}
                        selectedValues={selectedValues}
                        onChange={(nextValues) =>
                          setDraftValues((prev) => ({
                            ...prev,
                            [field.key]: serializeMultiFilterValue(nextValues),
                          }))
                        }
                      />
                    </div>
                  )
                }

                const currentVal = draftValues[field.key] || 'ALL'
                const selectedLabel =
                  currentVal === 'ALL'
                    ? field.allLabel
                    : (field.options.find((opt) => opt.value === currentVal)?.label ??
                      currentVal)

                return (
                  <div key={field.key} className="space-y-1.5">
                    <Label htmlFor={fieldId}>{field.label}</Label>
                    <Select
                      value={currentVal}
                      onValueChange={(next) =>
                        setDraftValues((prev) => ({
                          ...prev,
                          [field.key]: next || 'ALL',
                        }))
                      }
                    >
                      <SelectTrigger id={fieldId} className="w-full">
                        <SelectValue>{selectedLabel}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">{field.allLabel}</SelectItem>
                        {field.options.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )
              })}
            </div>

            <SheetFooter className="border-t px-5 py-4">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={handleClearAll}
              >
                Limpar filtros
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={handleCancel}
              >
                Cancelar
              </Button>
              <Button type="button" className="w-full" onClick={handleApply}>
                Aplicar
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      )}
    </>
  )
}
