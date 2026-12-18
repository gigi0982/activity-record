export function normalizePage(value: string | string[] | undefined) {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

export function buildPaginationHref(
  pathname: string,
  params: Record<string, string>,
  page: number
) {
  const query = new URLSearchParams(params);
  if (page > 1) query.set('page', String(page));
  else query.delete('page');
  const suffix = query.toString();
  return suffix ? `${pathname}?${suffix}` : pathname;
}

export function paginateItems<T>(items: T[], requestedPage: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    page,
    totalPages,
  };
}
