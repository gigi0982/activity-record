import Link from 'next/link';
import { ArrowLeft, Car, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getMonthRange, todayTW } from '@/lib/utils';
import { createTrip, deleteTrip } from './actions';

export default async function DriverReportPage({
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

  const [elders, trips] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.driverTrip.findMany({
      where: { siteId, date: { gte: start, lt: end } },
      include: { elder: { select: { name: true } } },
      orderBy: { date: 'desc' },
    }),
  ]);

  const totalFee = trips.reduce((s, t) => s + (t.fee ? Number(t.fee) : 0), 0);
  const byDate: Record<string, { count: number; fee: number }> = {};
  for (const t of trips) {
    const key = t.date.toISOString().split('T')[0];
    byDate[key] = byDate[key] || { count: 0, fee: 0 };
    byDate[key].count += 1;
    byDate[key].fee += t.fee ? Number(t.fee) : 0;
  }

  async function addAction(formData: FormData) {
    'use server';
    await createTrip(siteId, formData);
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Car className="w-5 h-5 text-orange-500" />
        司機接送報表
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <input
            type="date"
            name="date"
            required
            defaultValue={todayTW()}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <select
            name="direction"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="pickup">接送（去程）</option>
            <option value="dropoff">接送（回程）</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <select
            name="elderId"
            defaultValue=""
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="">長者（選填）</option>
            {elders.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            name="fee"
            placeholder="車資（選填）"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <input
          name="notes"
          placeholder="備註（選填）"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <button
          type="submit"
          className="w-full py-2 bg-orange-500 text-white rounded-lg text-sm font-medium hover:bg-orange-600"
        >
          新增趟次
        </button>
      </form>

      <form className="mb-3 flex gap-2">
        <input
          type="month"
          name="month"
          defaultValue={month}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <button type="submit" className="px-4 py-2 bg-white border rounded-lg text-sm">
          查詢
        </button>
      </form>

      <div className="bg-white rounded-xl shadow-sm p-3 mb-3 text-sm">
        {month}：<b>{trips.length}</b> 趟，車資合計 <b>${totalFee.toLocaleString()}</b>
      </div>

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {trips.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">本月無趟次</p>
        ) : (
          trips.map((t) => (
            <div key={t.id} className="flex items-center justify-between p-3">
              <div className="text-sm">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">
                    {t.date.toISOString().split('T')[0]}
                  </span>
                  <span className="text-xs bg-gray-100 rounded px-2 py-0.5">
                    {t.direction === 'pickup' ? '去程' : '回程'}
                  </span>
                  {t.elder && <span className="font-medium">{t.elder.name}</span>}
                </div>
                {t.notes && <div className="text-xs text-gray-500 mt-0.5">{t.notes}</div>}
              </div>
              <div className="flex items-center gap-3">
                {t.fee && (
                  <span className="font-semibold text-orange-600">
                    ${Number(t.fee).toLocaleString()}
                  </span>
                )}
                <form
                  action={async () => {
                    'use server';
                    await deleteTrip(siteId, t.id);
                  }}
                >
                  <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
