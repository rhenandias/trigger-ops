import { useEffect, useState } from 'react'
import { LayoutGrid, Table2 } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export type ViewMode = 'table' | 'cards'

export function useViewMode(storageKey: string, defaultMode: ViewMode = 'table') {
  const fullKey = `trigger_ops_view_${storageKey}`
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem(fullKey)
    return saved === 'cards' || saved === 'table' ? saved : defaultMode
  })

  useEffect(() => {
    localStorage.setItem(fullKey, viewMode)
  }, [fullKey, viewMode])

  return [viewMode, setViewMode] as const
}

interface ViewModeToggleProps {
  value: ViewMode
  onChange: (mode: ViewMode) => void
}

export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      spacing={0}
      value={[value]}
      onValueChange={(vals) => {
        const next = vals[0]
        if (next === 'table' || next === 'cards') {
          onChange(next)
        }
      }}
    >
      <ToggleGroupItem value="table" aria-label="Modo tabela" title="Exibir como tabela">
        <Table2 className="size-4" />
        <span className="hidden sm:inline">Tabela</span>
      </ToggleGroupItem>
      <ToggleGroupItem value="cards" aria-label="Modo cards" title="Exibir como cards">
        <LayoutGrid className="size-4" />
        <span className="hidden sm:inline">Cards</span>
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
