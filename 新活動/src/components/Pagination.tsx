import Link from 'next/link';
import { buildPaginationHref } from '@/lib/pagination';

export function Pagination({
  pathname,
  params,
  page,
  totalPages,
}: {
  pathname: string;
  params: Record<string, string>;
  page: number;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;

  const buttonClass =
    'inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50';

  return (
    <nav className="mt-5 flex items-center justify-center gap-3" aria-label="分頁導覽">
      {page > 1 ? <Link href={buildPaginationHref(pathname, params, page - 1)} className={buttonClass}>上一頁</Link> : null}
      <span className="text-sm text-gray-500">第 {page} / {totalPages} 頁</span>
      {page < totalPages ? <Link href={buildPaginationHref(pathname, params, page + 1)} className={buttonClass}>下一頁</Link> : null}
    </nav>
  );
}
