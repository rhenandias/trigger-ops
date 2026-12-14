export interface FilterOption {
  value: string
  label: string
}

export interface FilterFieldDefinition {
  key: string
  label: string
  allLabel: string
  options: FilterOption[]
  multiple?: boolean
  placeholder?: string
}

export function parseMultiFilterValue(value?: string): string[] {
  if (!value || value === 'ALL') return []
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function serializeMultiFilterValue(values: string[]): string {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean))).join(',')
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function matchesSearchQuery(
  query: string,
  ...candidates: Array<string | null | undefined>
): boolean {
  const normalizedQuery = normalizeSearchText(query.trim())
  if (!normalizedQuery) return true
  return candidates.some((candidate) => {
    if (!candidate) return false
    return normalizeSearchText(candidate).includes(normalizedQuery)
  })
}

export function hasActiveFilters(filterValues?: Record<string, string>): boolean {
  if (!filterValues) return false
  return Object.values(filterValues).some((val) => Boolean(val && val !== 'ALL'))
}
