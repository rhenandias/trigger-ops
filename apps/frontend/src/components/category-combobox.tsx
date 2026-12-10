import { useMemo, useState } from 'react'
import { Check, ChevronsUpDown, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

interface CategoryComboboxProps {
  value: string
  onChange: (value: string) => void
  categories: string[]
  disabled?: boolean
  placeholder?: string
}

export function CategoryCombobox({
  value,
  onChange,
  categories,
  disabled = false,
  placeholder = 'Selecione ou crie uma categoria...',
}: CategoryComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const trimmedSearch = search.trim()

  const filtered = useMemo(() => {
    if (!trimmedSearch) return categories
    const needle = trimmedSearch.toLowerCase()
    return categories.filter((c) => c.toLowerCase().includes(needle))
  }, [categories, trimmedSearch])

  const exactExists = useMemo(() => {
    if (!trimmedSearch) return true
    const needle = trimmedSearch.toLowerCase()
    return categories.some((c) => c.toLowerCase() === needle)
  }, [categories, trimmedSearch])

  const handleSelect = (nextValue: string) => {
    onChange(nextValue)
    setSearch('')
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span className={cn('truncate', !value && 'text-muted-foreground')}>
              {value || placeholder}
            </span>
            <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
          </Button>
        }
      />
      <PopoverContent align="start" className="w-[var(--anchor-width,280px)] min-w-60 p-2">
        <Input
          placeholder="Buscar ou criar categoria..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (trimmedSearch && !exactExists) {
                handleSelect(trimmedSearch)
              } else if (filtered.length > 0) {
                handleSelect(filtered[0])
              }
            }
          }}
          className="h-8 text-sm"
          autoFocus
        />

        <div className="mt-1.5 max-h-52 space-y-0.5 overflow-y-auto">
          {filtered.map((cat) => {
            const isSelected = value.toLowerCase() === cat.toLowerCase()
            return (
              <button
                key={cat}
                type="button"
                onClick={() => handleSelect(cat)}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                  isSelected && 'bg-accent/60 font-medium',
                )}
              >
                <span className="truncate">{cat}</span>
                {isSelected && <Check className="size-3.5 shrink-0 text-primary" />}
              </button>
            )
          })}

          {trimmedSearch && !exactExists && (
            <button
              type="button"
              onClick={() => handleSelect(trimmedSearch)}
              className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-primary/40 bg-primary/5 px-2 py-1.5 text-left text-sm font-medium text-primary transition-colors hover:bg-primary/10"
            >
              <Plus className="size-3.5 shrink-0" />
              <span className="truncate">Criar &ldquo;{trimmedSearch}&rdquo;</span>
            </button>
          )}

          {filtered.length === 0 && !trimmedSearch && (
            <p className="px-2 py-2 text-center text-xs text-muted-foreground">
              Digite o nome de uma nova categoria.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
