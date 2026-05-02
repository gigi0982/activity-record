import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getMonthRange } from '@/lib/utils';
import { ClipboardList, Plus, Users, Camera } from 'lucide-react';

export default async function ActivitiesPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sp.month || defaultMonth;
  const { start, end } = getMonthRange(month);

  const activities = await prisma.activity.findMany({
    where: { siteId, date: { gte: start, lt: end } },
    select: {
      id: true,
      date: true,
      time: true,
      topic: true,
      activityName: true,
      photos: true,
      leader: true,
      _count: { select: { participants: true } },
    },
    orderBy: [{ date: 'desc' }, { time: 'desc' }],
  });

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

      <form className="mb-4">
        <input
          type="month"
          name="month"
          aria-label="查詢活動月份"
          defaultValue={month}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <button
          type="submit"
          className="ml-2 rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30"
        >
          查詢
        </button>
      </form>

      {activities.length === 0 ? (
        <div className="bg-white rounded-xl p-12 text-center shadow-sm">
          <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 text-sm">{month} 尚無活動紀錄</p>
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
                {a.photos.length > 0 && (
                  <span className="flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    {a.photos.length} 張
                  </span>
                )}
                {a.leader && <span>帶領：{a.leader}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}

      <p className="mt-6 text-center text-xs text-gray-500">共 {activities.length} 場活動</p>
    </div>
  );
}
