export const DEFAULT_PAGE = 1;
export const DEFAULT_PER_PAGE = 100;
export const MAX_PER_PAGE = 1000;

export interface PaginationParams {
  page?: number | string;
  perPage?: number | string;
  limit?: number | string;
}

export interface NormalizedPagination {
  page: number;
  perPage: number;
  offset: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

export function normalizePagination(params?: PaginationParams): NormalizedPagination {
  const rawPage =
    params?.page !== undefined && params?.page !== ''
      ? Number(params.page)
      : DEFAULT_PAGE;
  const rawPerPage =
    params?.perPage !== undefined && params?.perPage !== ''
      ? Number(params.perPage)
      : params?.limit !== undefined && params?.limit !== ''
        ? Number(params.limit)
        : DEFAULT_PER_PAGE;

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : DEFAULT_PAGE;
  const perPage =
    Number.isFinite(rawPerPage) && rawPerPage >= 1
      ? Math.min(MAX_PER_PAGE, Math.floor(rawPerPage))
      : DEFAULT_PER_PAGE;

  return {
    page,
    perPage,
    offset: (page - 1) * perPage,
  };
}

export function buildPaginatedResult<T>(
  items: T[],
  total: number,
  page: number,
  perPage: number,
): PaginatedResult<T> {
  const safeTotal = Math.max(0, total);
  const totalPages = Math.max(1, Math.ceil(safeTotal / perPage));
  return {
    items,
    total: safeTotal,
    page: Math.min(Math.max(1, page), totalPages),
    perPage,
    totalPages,
  };
}

export function paginateArray<T>(
  allItems: T[],
  params?: PaginationParams,
): PaginatedResult<T> {
  const { page, perPage } = normalizePagination(params);
  const total = allItems.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const effectivePage = Math.min(page, totalPages);
  const offset = (effectivePage - 1) * perPage;
  const items = allItems.slice(offset, offset + perPage);
  return {
    items,
    total,
    page: effectivePage,
    perPage,
    totalPages,
  };
}
