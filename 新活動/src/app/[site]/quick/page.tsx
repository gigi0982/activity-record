import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Zap } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { todayTW } from '@/lib/utils';
import { saveQuickAttendance } from './actions';

const AUTO_DRIVER_NOTE = '快速登記自動帶入';
const AUTO_CREATED_BY = '快速登記';
const AM_LABEL = '上午';
const PM_LABEL = '下午';

function parseDateInput(dateText: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return null;
  const [year, month, day] = dateText.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  return candidate;
}

function hasQuickMarker(description: string | null, elderId: string, kind: 'meal' | 'selfAM' | 'selfPM') {
  return description?.includes(`[quick:${elderId}:${kind}]`) ?? false;
}

export default async function QuickPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ saved?: string; date?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const requestedDate = sp.date || todayTW();
  const selectedDateValue = parseDateInput(requestedDate);
  const selectedDate = selectedDateValue ? requestedDate : todayTW();
  const queryDate = selectedDateValue || parseDateInput(selectedDate);
  if (!queryDate) throw new Error('日期格式錯誤');

  const [elders, activities, driverTrips, autoFinanceRecords] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true, isSelfFunded: true, isForeign: true },
      orderBy: { name: 'asc' },
    }),
    prisma.activity.findMany({
      where: { siteId, date: queryDate, time: { in: [AM_LABEL, PM_LABEL] } },
      include: { participants: { select: { elderId: true } } },
    }),
    prisma.driverTrip.findMany({
      where: {
        siteId,
        date: queryDate,
        notes: { startsWith: AUTO_DRIVER_NOTE },
      },
      select: { elderId: true, direction: true },
    }),
    prisma.financeRecord.findMany({
      where: {
        siteId,
        date: queryDate,
        createdBy: AUTO_CREATED_BY,
        category: { in: ['餐費收入', '自費活動費'] },
      },
      select: { description: true },
    }),
  ]);

  const amAttendees = new Set(
    activities
      .filter((activity) => activity.time === AM_LABEL)
      .flatMap((activity) => activity.participants.map((p) => p.elderId))
  );
  const pmAttendees = new Set(
    activities
      .filter((activity) => activity.time === PM_LABEL)
      .flatMap((activity) => activity.participants.map((p) => p.elderId))
  );
  const pickupElders = new Set(
    driverTrips
      .filter((trip) => trip.direction === 'pickup' && trip.elderId)
      .map((trip) => trip.elderId as string)
  );
  const dropoffElders = new Set(
    driverTrips
      .filter((trip) => trip.direction === 'dropoff' && trip.elderId)
      .map((trip) => trip.elderId as string)
  );
  const mealElders = new Set(
    elders
      .filter((elder) =>
        autoFinanceRecords.some((record) => hasQuickMarker(record.description, elder.id, 'meal'))
      )
      .map((elder) => elder.id)
  );
  const selfAMElders = new Set(
    elders
      .filter((elder) =>
        autoFinanceRecords.some((record) => hasQuickMarker(record.description, elder.id, 'selfAM'))
      )
      .map((elder) => elder.id)
  );
  const selfPMElders = new Set(
    elders
      .filter((elder) =>
        autoFinanceRecords.some((record) => hasQuickMarker(record.description, elder.id, 'selfPM'))
      )
      .map((elder) => elder.id)
  );

  async function action(formData: FormData) {
    'use server';
    await saveQuickAttendance(siteId, formData);
  }

  return (
    <div className="max-w-5xl mx-auto p-4 pb-24">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      {sp.saved === '1' && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          已同步活動紀錄、月結收支與司機趟次。
        </div>
      )}

      <div className="rounded-2xl bg-blue-600 px-5 py-4 text-center text-white shadow-sm mb-4">
        <div className="text-sm opacity-90">{selectedDate}</div>
        <h1 className="text-2xl font-bold mt-1 flex items-center justify-center gap-2">
          <Zap className="w-6 h-6" />
          今日快速活動
        </h1>
      </div>

      <form action={action} className="space-y-4">
        <div className="bg-white rounded-xl shadow-sm p-4 grid gap-3 md:grid-cols-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">日期</label>
            <input
              type="date"
              name="date"
              defaultValue={selectedDate}
              required
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">上午活動主題</label>
            <input
              name="topicAM"
              defaultValue="快速活動"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">下午活動主題</label>
            <input
              name="topicPM"
              defaultValue="快速活動"
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm overflow-hidden">
          <div
            className="grid gap-1 bg-gray-100 px-3 py-2 text-center text-xs font-bold text-gray-600"
            style={{ gridTemplateColumns: 'minmax(120px,1fr) repeat(7, 56px)' }}
          >
            <div className="text-left">姓名</div>
            <div className="text-green-700">上午</div>
            <div className="text-green-600">下午</div>
            <div className="text-blue-600">來</div>
            <div className="text-purple-600">回</div>
            <div className="text-orange-600">餐</div>
            <div className="text-teal-600">自上</div>
            <div className="text-slate-600">自下</div>
          </div>

          {elders.length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">尚無長者，請先建立長者名單。</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {elders.map((elder) => (
                <div
                  key={elder.id}
                  className="grid gap-1 px-3 py-2 items-center text-center"
                  style={{ gridTemplateColumns: 'minmax(120px,1fr) repeat(7, 56px)' }}
                >
                  <div className="text-left">
                    <div className="font-semibold text-sm text-gray-800">{elder.name}</div>
                    <div className="mt-1 flex gap-1">
                      {elder.isSelfFunded && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                          自費
                        </span>
                      )}
                      {elder.isForeign && (
                        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                          外籍
                        </span>
                      )}
                    </div>
                  </div>
                  <QuickCheckbox
                    name="attendAM"
                    value={elder.id}
                    color="green"
                    defaultChecked={amAttendees.has(elder.id)}
                  />
                  <QuickCheckbox
                    name="attendPM"
                    value={elder.id}
                    color="green"
                    defaultChecked={pmAttendees.has(elder.id)}
                  />
                  <QuickCheckbox
                    name="pickupAM"
                    value={elder.id}
                    color="blue"
                    defaultChecked={pickupElders.has(elder.id)}
                  />
                  <QuickCheckbox
                    name="pickupPM"
                    value={elder.id}
                    color="purple"
                    defaultChecked={dropoffElders.has(elder.id)}
                  />
                  <QuickCheckbox
                    name="meal"
                    value={elder.id}
                    color="orange"
                    defaultChecked={mealElders.has(elder.id)}
                  />
                  <QuickCheckbox
                    name="selfAM"
                    value={elder.id}
                    color="teal"
                    defaultChecked={selfAMElders.has(elder.id) || (!amAttendees.has(elder.id) && elder.isSelfFunded)}
                  />
                  <QuickCheckbox
                    name="selfPM"
                    value={elder.id}
                    color="slate"
                    defaultChecked={selfPMElders.has(elder.id) || (!pmAttendees.has(elder.id) && elder.isSelfFunded)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-700">
          <b>連動規則：</b>上午/下午出席會更新同日期同時段活動參與者；自費長者會自動產生自費收入；搭車會依長者身份計算交通自付額，並同步建立司機趟次與駕駛薪資支出。
        </div>

        <button
          type="submit"
          className="fixed bottom-4 left-4 right-4 mx-auto max-w-5xl rounded-xl bg-emerald-600 py-4 text-lg font-bold text-white shadow-lg hover:bg-emerald-700"
        >
          ✓ 儲存並同步
        </button>
      </form>
    </div>
  );
}

function QuickCheckbox({
  name,
  value,
  color,
  defaultChecked,
}: {
  name: string;
  value: string;
  color: 'green' | 'blue' | 'purple' | 'orange' | 'teal' | 'slate';
  defaultChecked?: boolean;
}) {
  const colorClass = {
    green: 'accent-green-600',
    blue: 'accent-blue-600',
    purple: 'accent-purple-600',
    orange: 'accent-orange-500',
    teal: 'accent-teal-600',
    slate: 'accent-slate-600',
  }[color];

  return (
    <label className="inline-flex justify-center">
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className={`h-7 w-7 rounded border-gray-300 ${colorClass}`}
      />
    </label>
  );
}
