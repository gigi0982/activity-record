import Link from 'next/link';
import { ArrowLeft, Heart, AlertTriangle, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { todayTW } from '@/lib/utils';
import { createHealthRecord, deleteHealthRecord } from './actions';

export default async function HealthPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ elder?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;

  const elders = await prisma.elder.findMany({
    where: { siteId, isActive: true },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });

  const records = await prisma.healthRecord.findMany({
    where: { siteId, ...(sp.elder ? { elderId: sp.elder } : {}) },
    include: { elder: { select: { name: true } } },
    orderBy: [{ date: 'desc' }, { time: 'desc' }],
    take: 50,
  });

  async function addAction(formData: FormData) {
    'use server';
    await createHealthRecord(siteId, formData);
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
        <Heart className="w-5 h-5 text-rose-500" />
        健康紀錄
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <select
            name="elderId"
            required
            defaultValue=""
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="" disabled>
              選擇長者…
            </option>
            {elders.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            name="date"
            required
            defaultValue={todayTW()}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>

        <div className="grid grid-cols-4 gap-2">
          <input
            type="number"
            name="systolic"
            placeholder="收縮壓"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            type="number"
            name="diastolic"
            placeholder="舒張壓"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            type="number"
            name="pulse"
            placeholder="脈搏"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            type="number"
            step="0.1"
            name="temperature"
            placeholder="體溫°C"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            step="0.1"
            name="weight"
            placeholder="體重 kg（選填）"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            name="time"
            placeholder="時間 09:00（選填）"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>

        <textarea
          name="notes"
          placeholder="備註（選填）"
          rows={2}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />

        <button
          type="submit"
          className="w-full py-2 bg-rose-500 text-white rounded-lg text-sm font-medium hover:bg-rose-600"
        >
          新增紀錄
        </button>
      </form>

      <form className="mb-3">
        <select
          name="elder"
          defaultValue={sp.elder || ''}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        >
          <option value="">全部長者</option>
          {elders.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </form>

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {records.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">尚無紀錄</p>
        ) : (
          records.map((r) => {
            const hasAbnormal =
              (r.bpStatus && r.bpStatus !== '正常') ||
              (r.tempStatus && r.tempStatus !== '正常');
            return (
              <div key={r.id} className="flex items-start justify-between p-3">
                <div className="text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{r.elder.name}</span>
                    <span className="text-xs text-gray-500">
                      {r.date.toISOString().split('T')[0]} {r.time || ''}
                    </span>
                    {hasAbnormal && <AlertTriangle className="w-3.5 h-3.5 text-orange-500" />}
                  </div>
                  <div className="text-xs text-gray-600 mt-1 space-x-3">
                    {r.systolic && r.diastolic && (
                      <span>
                        血壓 {r.systolic}/{r.diastolic}{' '}
                        {r.bpStatus && (
                          <span
                            className={
                              r.bpStatus === '正常' ? 'text-green-600' : 'text-orange-600'
                            }
                          >
                            ({r.bpStatus})
                          </span>
                        )}
                      </span>
                    )}
                    {r.pulse && <span>脈 {r.pulse}</span>}
                    {r.temperature && (
                      <span>
                        溫 {String(r.temperature)}°C{' '}
                        {r.tempStatus && r.tempStatus !== '正常' && (
                          <span className="text-orange-600">({r.tempStatus})</span>
                        )}
                      </span>
                    )}
                    {r.weight && <span>重 {String(r.weight)}kg</span>}
                  </div>
                  {r.notes && <div className="text-xs text-gray-500 mt-1">{r.notes}</div>}
                </div>
                <form
                  action={async () => {
                    'use server';
                    await deleteHealthRecord(siteId, r.id);
                  }}
                >
                  <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </form>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
