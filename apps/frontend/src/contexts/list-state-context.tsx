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

export const DEFAULT_TABLE_PAGE = 1
export const DEFAULT_TABLE_PER_PAGE = 100
export const MAX_TABLE_PER_PAGE = 1000

export interface ListFilterSnapshot {
  search: string
  filterValues: Record<string, string>
  page?: number
  perPage?: number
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
  setSnapshot: (key: string, snapshot: Partial<ListFilterSnapshot>) => void
  getSelection: (key: string) => string[] | undefined
  setSelection: (key: string, selectedIds: string[]) => void
  removeSelectedFromList: (key: string, id: string) => void
  removeManySelectedFromList: (key: string, ids: string[]) => void
}

const ListStateContext = createContext<ListStateContextValue | null>(null)

function sanitizePage(val: number | undefined, fallback = DEFAULT_TABLE_PAGE): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 1) return fallback
  return Math.floor(val)
}

function sanitizePerPage(val: number | undefined, fallback = DEFAULT_TABLE_PER_PAGE): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 1) return fallback
  return Math.min(MAX_TABLE_PER_PAGE, Math.floor(val))
}

export function ListStateProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<Map<string, ListFilterSnapshot>>(new Map())
  const selectionRef = useRef<Map<string, string[]>>(new Map())

  const getSnapshot = useCallback((key: string) => {
    return storeRef.current.get(key)
  }, [])

  const setSnapshot = useCallback((key: string, snapshot: Partial<ListFilterSnapshot>) => {
    const prev = storeRef.current.get(key)
    storeRef.current.set(key, {
      search: snapshot.search ?? prev?.search ?? '',
      filterValues: snapshot.filterValues ?? prev?.filterValues ?? {},
      page: snapshot.page ?? prev?.page ?? DEFAULT_TABLE_PAGE,
      perPage: snapshot.perPage ?? prev?.perPage ?? DEFAULT_TABLE_PER_PAGE,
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
  defaultPerPage: number = DEFAULT_TABLE_PER_PAGE,
) {
  const ctx = useContext(ListStateContext)
  const location = useLocation()
  const locState = (location.state as RestoredNavigationState | null) ?? null

  const initialSnapshot = useMemo<Required<Omit<ListFilterSnapshot, 'selectedIds'>>>(() => {
    if (locState?.restoredListKey === listKey && locState.restoredSnapshot) {
      return {
        search: locState.restoredSnapshot.search ?? '',
        filterValues: { ...(locState.restoredSnapshot.filterValues ?? {}) },
        page: sanitizePage(locState.restoredSnapshot.page, DEFAULT_TABLE_PAGE),
        perPage: sanitizePerPage(locState.restoredSnapshot.perPage, defaultPerPage),
      }
    }
    const saved = ctx?.getSnapshot(listKey)
    if (saved) {
      return {
        search: saved.search,
        filterValues: { ...saved.filterValues },
        page: sanitizePage(saved.page, DEFAULT_TABLE_PAGE),
        perPage: sanitizePerPage(saved.perPage, defaultPerPage),
      }
    }
    return {
      search: '',
      filterValues: { ...(defaultFilterValues ?? {}) },
      page: DEFAULT_TABLE_PAGE,
      perPage: sanitizePerPage(defaultPerPage, DEFAULT_TABLE_PER_PAGE),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey])

  const [search, setSearchState] = useState<string>(initialSnapshot.search)
  const [filterValues, setFilterValuesState] = useState<Record<string, string>>(
    initialSnapshot.filterValues,
  )
  const [page, setPageState] = useState<number>(initialSnapshot.page)
  const [perPage, setPerPageState] = useState<number>(initialSnapshot.perPage)

  const setSearch = useCallback((nextSearch: string) => {
    setSearchState(nextSearch)
    setPageState(DEFAULT_TABLE_PAGE)
  }, [])

  const setFilterValues = useCallback((nextValues: Record<string, string>) => {
    setFilterValuesState(nextValues)
    setPageState(DEFAULT_TABLE_PAGE)
  }, [])

  const setPage = useCallback((nextPage: number) => {
    setPageState(sanitizePage(nextPage, DEFAULT_TABLE_PAGE))
  }, [])

  const setPerPage = useCallback(
    (nextPerPage: number) => {
      setPerPageState(sanitizePerPage(nextPerPage, defaultPerPage))
      setPageState(DEFAULT_TABLE_PAGE)
    },
    [defaultPerPage],
  )

  useEffect(() => {
    if (locState?.restoredListKey === listKey && locState.restoredSnapshot) {
      setSearchState(locState.restoredSnapshot.search ?? '')
      setFilterValuesState({ ...(locState.restoredSnapshot.filterValues ?? {}) })
      setPageState(sanitizePage(locState.restoredSnapshot.page, DEFAULT_TABLE_PAGE))
      setPerPageState(sanitizePerPage(locState.restoredSnapshot.perPage, defaultPerPage))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, listKey])

  useEffect(() => {
    ctx?.setSnapshot(listKey, { search, filterValues, page, perPage })
  }, [ctx, listKey, search, filterValues, page, perPage])

  const buildDetailNavState = useCallback(
    (fromPath: string, fromLabel: string): DetailNavigationState => ({
      fromPath,
      fromLabel,
      fromListKey: listKey,
      snapshot: {
        search,
        filterValues: { ...filterValues },
        page,
        perPage,
        selectedIds: [...(ctx?.getSelection(listKey) ?? [])],
      },
    }),
    [ctx, listKey, search, filterValues, page, perPage],
  )

  return {
    search,
    setSearch,
    filterValues,
    setFilterValues,
    page,
    setPage,
    perPage,
    setPerPage,
    buildDetailNavState,
  }
}

export function usePersistedTablePagination(
  listKey: string,
  defaultPerPage: number = DEFAULT_TABLE_PER_PAGE,
) {
  const ctx = useContext(ListStateContext)
  const location = useLocation()
  const locState = (location.state as RestoredNavigationState | null) ?? null

  const initial = useMemo(() => {
    if (locState?.restoredListKey === listKey && locState.restoredSnapshot) {
      return {
        page: sanitizePage(locState.restoredSnapshot.page, DEFAULT_TABLE_PAGE),
        perPage: sanitizePerPage(locState.restoredSnapshot.perPage, defaultPerPage),
      }
    }
    const saved = ctx?.getSnapshot(listKey)
    if (saved) {
      return {
        page: sanitizePage(saved.page, DEFAULT_TABLE_PAGE),
        perPage: sanitizePerPage(saved.perPage, defaultPerPage),
      }
    }
    return {
      page: DEFAULT_TABLE_PAGE,
      perPage: sanitizePerPage(defaultPerPage, DEFAULT_TABLE_PER_PAGE),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey])

  const [page, setPageState] = useState<number>(initial.page)
  const [perPage, setPerPageState] = useState<number>(initial.perPage)

  useEffect(() => {
    if (locState?.restoredListKey === listKey && locState.restoredSnapshot) {
      setPageState(sanitizePage(locState.restoredSnapshot.page, DEFAULT_TABLE_PAGE))
      setPerPageState(sanitizePerPage(locState.restoredSnapshot.perPage, defaultPerPage))
    } else {
      const saved = ctx?.getSnapshot(listKey)
      if (saved) {
        setPageState(sanitizePage(saved.page, DEFAULT_TABLE_PAGE))
        setPerPageState(sanitizePerPage(saved.perPage, defaultPerPage))
      } else {
        setPageState(DEFAULT_TABLE_PAGE)
        setPerPageState(sanitizePerPage(defaultPerPage, DEFAULT_TABLE_PER_PAGE))
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, listKey])

  useEffect(() => {
    ctx?.setSnapshot(listKey, { page, perPage })
  }, [ctx, listKey, page, perPage])

  const setPage = useCallback((nextPage: number) => {
    setPageState(sanitizePage(nextPage, DEFAULT_TABLE_PAGE))
  }, [])

  const setPerPage = useCallback(
    (nextPerPage: number) => {
      setPerPageState(sanitizePerPage(nextPerPage, defaultPerPage))
      setPageState(DEFAULT_TABLE_PAGE)
    },
    [defaultPerPage],
  )

  const resetPage = useCallback(() => {
    setPageState(DEFAULT_TABLE_PAGE)
  }, [])

  const buildDetailNavState = useCallback(
    (fromPath: string, fromLabel: string): DetailNavigationState => ({
      fromPath,
      fromLabel,
      fromListKey: listKey,
      snapshot: {
        search: ctx?.getSnapshot(listKey)?.search ?? '',
        filterValues: { ...(ctx?.getSnapshot(listKey)?.filterValues ?? {}) },
        page,
        perPage,
        selectedIds: [...(ctx?.getSelection(listKey) ?? [])],
      },
    }),
    [ctx, listKey, page, perPage],
  )

  return {
    page,
    setPage,
    perPage,
    setPerPage,
    resetPage,
    buildDetailNavState,
  }
}

export function paginateClientList<T>(allItems: T[], page: number, perPage: number) {
  const safePerPage = sanitizePerPage(perPage, DEFAULT_TABLE_PER_PAGE)
  const total = allItems.length
  const totalPages = Math.max(1, Math.ceil(total / safePerPage))
  const effectivePage = Math.min(sanitizePage(page, DEFAULT_TABLE_PAGE), totalPages)
  const offset = (effectivePage - 1) * safePerPage
  return {
    items: allItems.slice(offset, offset + safePerPage),
    total,
    page: effectivePage,
    perPage: safePerPage,
    totalPages,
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
