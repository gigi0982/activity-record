import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getMonthRange } from '@/lib/utils';
import { normalizePage } from '@/lib/pagination';
import { Pagination } from '@/components/Pagination';
import { ClipboardList, Plus, Users, Camera, Search } from 'lucide-react';

const PAGE_SIZE = 20;

export default async function ActivitiesPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ month?: string; q?: string; page?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sp.month || defaultMonth;
  const query = String(sp.q || '').trim().slice(0, 100);
  const requestedPage = normalizePage(sp.page);
  const { start, end } = getMonthRange(month);

  const where = {
    siteId,
    date: { gte: start, lt: end },
    ...(query
      ? {
          OR: [
            { topic: { contains: query, mode: 'insensitive' as const } },
            { activityName: { contains: query, mode: 'insensitive' as const } },
            { leader: { contains: query, mode: 'insensitive' as const } },
            { coLeader: { contains: query, mode: 'insensitive' as const } },
            { recorder: { contains: query, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };
  const total = await prisma.activity.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const activities = await prisma.activity.findMany({
    where,
    select: {
      id: true,
      date: true,
      time: true,
      topic: true,
      activityName: true,
      leader: true,
      _count: { select: { participants: true } },
    },
    orderBy: [{ date: 'desc' }, { time: 'desc' }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  // 照片以 base64 存在 photos 欄位，整包撈出會產生大量 egress；這裡只取張數。
  const photoCountRows =
    activities.length > 0
      ? await prisma.$queryRaw<{ id: string; count: number }[]>`
          SELECT id, COALESCE(array_length(photos, 1), 0)::int AS count
          FROM activities
          WHERE id = ANY(${activities.map((activity) => activity.id)}::uuid[])
        `
      : [];
  const photoCountById = new Map(photoCountRows.map((row) => [row.id, Number(row.count)]));

  return (
    <div className="max-w-4xl mx-auto p-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-sky-600" />
          活動列表
        </h1>
        <Link
          href={`/${siteId}/activities/new`}
          className="flex items-center gap-1 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-700 text-sm"
        >
          <Plus className="w-4 h-4" />
          新增
        </Link>
      </div>

      <form className="mb-4 grid gap-2 sm:grid-cols-[auto_1fr_auto]">
        <input
          type="month"
          name="month"
          aria-label="查詢活動月份"
          defaultValue={month}
          className="min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
        />
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="搜尋主題、活動名稱或帶領者"
            aria-label="搜尋活動"
            className="min-h-11 w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30"
        >
          查詢
        </button>
      </form>

      {activities.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center shadow-sm">
          <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">
            {query ? `${month} 找不到符合「${query}」的活動` : `${month} 尚無活動紀錄`}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {query ? (
              <Link
                href={`/${siteId}/activities?month=${encodeURIComponent(month)}`}
                className="inline-flex min-h-11 items-center rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                清除搜尋
              </Link>
            ) : null}
            <Link
              href={`/${siteId}/activities/new`}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
            >
              <Plus className="h-4 w-4" />
              新增活動
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {activities.map((a) => (
            <Link
              key={a.id}
              href={`/${siteId}/activities/${a.id}`}
              className="block bg-white rounded-xl p-4 shadow-sm hover:shadow-md transition"
            >
              <div className="flex justify-between items-start mb-2">
                <div>
                  <div className="text-sm text-gray-500">
                    {a.date.toISOString().split('T')[0]} {a.time || ''}
                  </div>
                  <div className="font-semibold text-gray-800 mt-0.5">{a.topic}</div>
                  {a.activityName && <div className="text-xs text-gray-500 mt-0.5">{a.activityName}</div>}
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs text-gray-500 mt-2">
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  {a._count.participants} 人
                </span>
                {(photoCountById.get(a.id) ?? 0) > 0 && (
                  <span className="flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    {photoCountById.get(a.id)} 張
                  </span>
                )}
                {a.leader && <span>帶領：{a.leader}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}

      <p className="mt-6 text-center text-xs text-gray-500">
        {query ? `搜尋「${query}」，共 ${total} 場活動` : `共 ${total} 場活動`}
      </p>
      <Pagination
        pathname={`/${siteId}/activities`}
        params={{ month, ...(query ? { q: query } : {}) }}
        page={page}
        totalPages={totalPages}
      />
    </div>
  );
}
