import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  useListStateStore,
  type RestoredNavigationState,
} from '@/contexts/list-state-context'

export function useRowSelection(visibleIds: string[], listKey?: string) {
  const store = useListStateStore()
  const location = useLocation()
  const locState = (location.state as RestoredNavigationState | null) ?? null

  const initialSelection = useMemo<string[]>(() => {
    if (!listKey) return []
    if (
      locState?.restoredListKey === listKey &&
      Array.isArray(locState.restoredSnapshot?.selectedIds)
    ) {
      return [...locState.restoredSnapshot.selectedIds]
    }
    const saved = store?.getSelection(listKey)
    if (saved) {
      return [...saved]
    }
    return []
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey])

  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelection)

  useEffect(() => {
    if (
      listKey &&
      locState?.restoredListKey === listKey &&
      Array.isArray(locState.restoredSnapshot?.selectedIds)
    ) {
      setSelectedIds([...locState.restoredSnapshot.selectedIds])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, listKey])

  useEffect(() => {
    if (listKey) {
      store?.setSelection(listKey, selectedIds)
    }
  }, [store, listKey, selectedIds])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const isSelected = useCallback(
    (id: string) => selectedSet.has(id),
    [selectedSet],
  )

  const toggleOne = useCallback((id: string, checked?: boolean) => {
    setSelectedIds((prev) => {
      const exists = prev.includes(id)
      const shouldSelect = checked !== undefined ? checked : !exists
      if (shouldSelect) {
        return exists ? prev : [...prev, id]
      }
      return exists ? prev.filter((item) => item !== id) : prev
    })
  }, [])

  const allVisibleSelected = useMemo(
    () => visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id)),
    [visibleIds, selectedSet],
  )

  const someVisibleSelected = useMemo(
    () => !allVisibleSelected && visibleIds.some((id) => selectedSet.has(id)),
    [allVisibleSelected, visibleIds, selectedSet],
  )

  const toggleAllVisible = useCallback(() => {
    if (visibleIds.length === 0) return
    setSelectedIds((prev) => {
      const prevSet = new Set(prev)
      const everyVisibleSelected = visibleIds.every((id) => prevSet.has(id))
      if (everyVisibleSelected) {
        const visibleSet = new Set(visibleIds)
        return prev.filter((id) => !visibleSet.has(id))
      }
      const next = [...prev]
      for (const id of visibleIds) {
        if (!prevSet.has(id)) {
          next.push(id)
        }
      }
      return next
    })
  }, [visibleIds])

  const removeSelected = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev))
  }, [])

  const removeManySelected = useCallback((ids: string[]) => {
    if (ids.length === 0) return
    const idSet = new Set(ids)
    setSelectedIds((prev) =>
      prev.some((x) => idSet.has(x)) ? prev.filter((x) => !idSet.has(x)) : prev,
    )
  }, [])

  const clearSelection = useCallback(() => {
    setSelectedIds([])
  }, [])

  return {
    selectedIds,
    selectedCount: selectedIds.length,
    isSelected,
    toggleOne,
    toggleAllVisible,
    allVisibleSelected,
    someVisibleSelected,
    removeSelected,
    removeManySelected,
    clearSelection,
  }
}
