import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'

export interface ListFilterSnapshot {
  search: string
  filterValues: Record<string, string>
  selectedIds?: string[]
}

export interface DetailNavigationState {
  fromPath: string
  fromLabel: string
  fromListKey: string
  snapshot: ListFilterSnapshot
}

export interface RestoredNavigationState {
  restoredListKey?: string
  restoredSnapshot?: ListFilterSnapshot
}

interface ListStateContextValue {
  getSnapshot: (key: string) => ListFilterSnapshot | undefined
  setSnapshot: (key: string, snapshot: ListFilterSnapshot) => void
  getSelection: (key: string) => string[] | undefined
  setSelection: (key: string, selectedIds: string[]) => void
  removeSelectedFromList: (key: string, id: string) => void
  removeManySelectedFromList: (key: string, ids: string[]) => void
}

const ListStateContext = createContext<ListStateContextValue | null>(null)

export function ListStateProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<Map<string, ListFilterSnapshot>>(new Map())
  const selectionRef = useRef<Map<string, string[]>>(new Map())

  const getSnapshot = useCallback((key: string) => {
    return storeRef.current.get(key)
  }, [])

  const setSnapshot = useCallback((key: string, snapshot: ListFilterSnapshot) => {
    const prev = storeRef.current.get(key)
    storeRef.current.set(key, {
      ...prev,
      ...snapshot,
      selectedIds: snapshot.selectedIds ?? prev?.selectedIds,
    })
  }, [])

  const getSelection = useCallback((key: string) => {
    return selectionRef.current.get(key)
  }, [])

  const setSelection = useCallback((key: string, selectedIds: string[]) => {
    selectionRef.current.set(key, selectedIds)
    const prev = storeRef.current.get(key)
    if (prev) {
      storeRef.current.set(key, { ...prev, selectedIds })
    }
  }, [])

  const removeSelectedFromList = useCallback((key: string, id: string) => {
    const current = selectionRef.current.get(key)
    if (current && current.includes(id)) {
      const next = current.filter((item) => item !== id)
      selectionRef.current.set(key, next)
      const prev = storeRef.current.get(key)
      if (prev) {
        storeRef.current.set(key, { ...prev, selectedIds: next })
      }
    }
  }, [])

  const removeManySelectedFromList = useCallback((key: string, ids: string[]) => {
    if (ids.length === 0) return
    const current = selectionRef.current.get(key)
    if (!current || current.length === 0) return
    const idSet = new Set(ids)
    if (!current.some((item) => idSet.has(item))) return
    const next = current.filter((item) => !idSet.has(item))
    selectionRef.current.set(key, next)
    const prev = storeRef.current.get(key)
    if (prev) {
      storeRef.current.set(key, { ...prev, selectedIds: next })
    }
  }, [])

  const value = useMemo(
    () => ({
      getSnapshot,
      setSnapshot,
      getSelection,
      setSelection,
      removeSelectedFromList,
      removeManySelectedFromList,
    }),
    [
      getSnapshot,
      setSnapshot,
      getSelection,
      setSelection,
      removeSelectedFromList,
      removeManySelectedFromList,
    ],
  )

  return <ListStateContext.Provider value={value}>{children}</ListStateContext.Provider>
}

export function useListStateStore() {
  return useContext(ListStateContext)
}

export function usePersistedListFilters(
  listKey: string,
  defaultFilterValues?: Record<string, string>,
) {
  const ctx = useContext(ListStateContext)
  const location = useLocation()
  const locState = (location.state as RestoredNavigationState | null) ?? null

  const initialSnapshot = useMemo<ListFilterSnapshot>(() => {
    if (locState?.restoredListKey === listKey && locState.restoredSnapshot) {
      return {
        search: locState.restoredSnapshot.search ?? '',
        filterValues: { ...(locState.restoredSnapshot.filterValues ?? {}) },
      }
    }
    const saved = ctx?.getSnapshot(listKey)
    if (saved) {
      return {
        search: saved.search,
        filterValues: { ...saved.filterValues },
      }
    }
    return {
      search: '',
      filterValues: { ...(defaultFilterValues ?? {}) },
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey])

  const [search, setSearch] = useState<string>(initialSnapshot.search)
  const [filterValues, setFilterValues] = useState<Record<string, string>>(
    initialSnapshot.filterValues,
  )

  useEffect(() => {
    if (locState?.restoredListKey === listKey && locState.restoredSnapshot) {
      setSearch(locState.restoredSnapshot.search ?? '')
      setFilterValues({ ...(locState.restoredSnapshot.filterValues ?? {}) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, listKey])

  useEffect(() => {
    ctx?.setSnapshot(listKey, { search, filterValues })
  }, [ctx, listKey, search, filterValues])

  const buildDetailNavState = useCallback(
    (fromPath: string, fromLabel: string): DetailNavigationState => ({
      fromPath,
      fromLabel,
      fromListKey: listKey,
      snapshot: {
        search,
        filterValues: { ...filterValues },
        selectedIds: [...(ctx?.getSelection(listKey) ?? [])],
      },
    }),
    [ctx, listKey, search, filterValues],
  )

  return {
    search,
    setSearch,
    filterValues,
    setFilterValues,
    buildDetailNavState,
  }
}

export function resolveBackNavigation(
  locationState: unknown,
  fallbackPath: string,
  fallbackLabel: string,
): {
  returnPath: string
  returnLabel: string
  returnState: RestoredNavigationState | undefined
} {
  const nav = locationState as Partial<DetailNavigationState> | null
  if (nav && typeof nav.fromPath === 'string' && nav.fromListKey && nav.snapshot) {
    return {
      returnPath: nav.fromPath,
      returnLabel: nav.fromLabel || fallbackLabel,
      returnState: {
        restoredListKey: nav.fromListKey,
        restoredSnapshot: nav.snapshot,
      },
    }
  }
  return {
    returnPath: fallbackPath,
    returnLabel: fallbackLabel,
    returnState: undefined,
  }
}
