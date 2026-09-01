import { CheckCircle2, Zap } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import {
  AM_LABEL,
  PM_LABEL,
  QUICK_AUTO_CREATED_BY,
  QUICK_AUTO_DRIVER_NOTE,
  buildQuickRegistrationRows,
  buildQuickSlotStatusMap,
  type QuickSlotStatus,
  isQuickElderTransportTrip,
} from '@/lib/quick-registration';
import { buildQuickMealSourceLabels } from '@/lib/meal-vendors';
import { calculateBd03Usage, BD03_TRANSPORT_UNIT_FEE } from '@/lib/transport-billing';
import { formatDate, getMonthRange, todayTW } from '@/lib/utils';
import { SubmitButton } from '@/components/SubmitButton';
import { QuickDateNavigator } from './QuickDateNavigator';
import { QuickRegistrationRows, type QuickRegistrationRow } from './QuickRegistrationRows';
import { saveQuickAttendance } from './actions';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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
  const monthRange = getMonthRange(selectedDate.slice(0, 7));

  const [elders, activities, driverTrips, monthlyDriverTrips, autoFinanceRecords, mealVendors] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: {
        id: true,
        name: true,
        isSelfFunded: true,
        isForeign: true,
        bd03Quota: true,
        welfareStatus: true,
      },
      orderBy: { name: 'asc' },
    }),
    prisma.activity.findMany({
      where: { siteId, date: queryDate, time: { in: [AM_LABEL, PM_LABEL] } },
      include: { participants: { select: { elderId: true, notes: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.driverTrip.findMany({
      where: {
        siteId,
        date: queryDate,
        notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
      },
      select: { elderId: true, direction: true, notes: true },
    }),
    prisma.driverTrip.findMany({
      where: {
        siteId,
        date: { gte: monthRange.start, lt: monthRange.end },
        notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
      },
      select: { elderId: true, direction: true, notes: true, date: true },
    }),
    prisma.financeRecord.findMany({
      where: {
        siteId,
        date: queryDate,
        createdBy: QUICK_AUTO_CREATED_BY,
        category: { in: ['餐費收入', '外傭餐費收入', '自費活動費'] },
      },
      select: { description: true },
    }),
    prisma.mealVendor.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true, kind: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const elderMealSourceLabels = buildQuickMealSourceLabels(
    mealVendors.filter((vendor) => vendor.kind === 'elder'),
    siteId
  );
  const caregiverMealSourceLabels = buildQuickMealSourceLabels(
    mealVendors.filter((vendor) => vendor.kind === 'caregiver'),
    siteId
  );

  const amActivity =
    activities.find((activity) => activity.time === AM_LABEL && activity.createdBy === QUICK_AUTO_CREATED_BY) ??
    activities.find((activity) => activity.time === AM_LABEL);
  const pmActivity =
    activities.find((activity) => activity.time === PM_LABEL && activity.createdBy === QUICK_AUTO_CREATED_BY) ??
    activities.find((activity) => activity.time === PM_LABEL);
  const amStatuses = buildQuickSlotStatusMap(activities, AM_LABEL);
  const pmStatuses = buildQuickSlotStatusMap(activities, PM_LABEL);
  const amAttendees = new Set(amStatuses.keys());
  const pmAttendees = new Set(pmStatuses.keys());
  const nonBillingCount =
    countStatuses(amStatuses, 'unpaid') +
    countStatuses(pmStatuses, 'unpaid');
  const baseMonthlyBd03Trips = countMonthlyBd03Trips(monthlyDriverTrips, selectedDate);
  const baseBd03UsedByElderId = new Map(
    elders.map((elder) => [
      elder.id,
      calculateBd03Usage(baseMonthlyBd03Trips.get(elder.id) ?? 0, BD03_TRANSPORT_UNIT_FEE),
    ])
  );
  const quickRows: QuickRegistrationRow[] = buildQuickRegistrationRows({
    elders: elders.map((elder) => ({
      ...elder,
      bd03Quota: elder.bd03Quota === null ? null : Number(elder.bd03Quota),
    })),
    activities,
    driverTrips,
    autoFinanceRecords,
    baseBd03UsedByElderId,
  });
  const pickupElders = new Set(quickRows.filter((row) => row.defaultPickup).map((row) => row.id));
  const dropoffElders = new Set(quickRows.filter((row) => row.defaultDropoff).map((row) => row.id));
  const caregiverPickupElders = new Set(
    quickRows.filter((row) => row.defaultCaregiverPickup).map((row) => row.id)
  );
  const caregiverDropoffElders = new Set(
    quickRows.filter((row) => row.defaultCaregiverDropoff).map((row) => row.id)
  );
  const mealElders = new Set(quickRows.filter((row) => row.defaultMeal).map((row) => row.id));
  const caregiverMealElders = new Set(
    quickRows.filter((row) => row.defaultCaregiverMeal).map((row) => row.id)
  );

  async function action(formData: FormData) {
    'use server';
    await saveQuickAttendance(siteId, formData);
  }

  return (
    <div className="safe-area-x mx-auto max-w-[1500px] py-2 pb-24">
      <BackLink href={`/${siteId}`} className="mb-3">返回</BackLink>

      {sp.saved === '1' && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-base font-semibold text-emerald-700">
          <CheckCircle2 className="w-4 h-4" />
          已同步活動紀錄、月結收支與司機趟次。
        </div>
      )}

      <form action={action} className="space-y-3">
        <section className="sticky top-0 z-30 rounded-2xl border border-blue-100 bg-white/95 p-2 shadow-md shadow-blue-100/50 backdrop-blur">
          <div className="flex flex-col gap-2 xl:flex-row xl:items-end">
            <div className="rounded-xl bg-blue-600 px-4 py-2.5 text-white xl:w-56">
              <div className="text-sm font-medium opacity-90">{selectedDate}</div>
              <h1 className="mt-0.5 flex items-center gap-2 text-xl font-bold">
                <Zap className="h-5 w-5" />
                快速登打
              </h1>
            </div>

            <label className="block flex-1">
              <span className="mb-1 block text-sm font-bold text-gray-700">日期</span>
              <QuickDateNavigator siteId={siteId} selectedDate={selectedDate} />
            </label>
            <label className="block flex-1">
              <span className="mb-1 block text-sm font-bold text-gray-700">上午活動主題</span>
              <input
                name="topicAM"
                defaultValue={amActivity?.topic || '快速活動'}
                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-base font-semibold"
              />
            </label>
            <label className="block flex-1">
              <span className="mb-1 block text-sm font-bold text-gray-700">下午活動主題</span>
              <input
                name="topicPM"
                defaultValue={pmActivity?.topic || '快速活動'}
                className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-base font-semibold"
              />
            </label>
            <SubmitButton
              pendingText="同步中…"
              className="hidden min-h-12 rounded-xl bg-emerald-600 px-6 text-lg font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-70 xl:inline-flex xl:items-center xl:justify-center"
            >
              ✓ 儲存同步
            </SubmitButton>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2 lg:grid-cols-6">
            <QuickStat label="上午" value={`${amAttendees.size} 人`} color="green" />
            <QuickStat label="下午" value={`${pmAttendees.size} 人`} color="emerald" />
            <QuickStat label="長者車" value={`${pickupElders.size + dropoffElders.size} 趟`} color="blue" />
            <QuickStat
              label="外傭車"
              value={`${caregiverPickupElders.size + caregiverDropoffElders.size} 趟`}
              color="purple"
            />
            <QuickStat label="用餐" value={`${mealElders.size + caregiverMealElders.size} 份`} color="orange" />
            <QuickStat label="欠卡" value={`${nonBillingCount} 人次`} color="amber" />
          </div>

          <details className="mt-2 rounded-xl border border-amber-100 bg-amber-50 px-4 py-1.5 text-sm text-amber-800">
            <summary className="cursor-pointer font-bold">登記提醒與連動規則</summary>
            <p className="mt-2">
              「實到」會更新活動參與者並可產生餐費、自費活動費、交通自付額、外傭費用與駕駛薪資；
              「欠卡」只帶入活動紀錄，不產生任何收費或車趟薪資。
            </p>
            <p className="mt-2 font-medium">
              狀態說明：「實到」與「欠卡」都算出席；「未到／待確認」不算出席，也不會出現在健康量測名單。
            </p>
            <p className="mt-2">
              長者餐與外傭餐可分開選便當來源；若實際採購是不同店家或不同單價，請到支出登記拆成不同筆「便當餐費」。
            </p>
          </details>
        </section>

        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-2.5">
            <div>
              <h2 className="text-xl font-bold text-gray-900">長者登記清單</h2>
              <p className="text-sm text-gray-500">已放大可視登打區，不必縮小網頁；姓名與 BD03 欄會固定，方便連續登打。</p>
            </div>
            <div className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
              共 {quickRows.length} 位
            </div>
          </div>
          <div className="min-h-[420px] overflow-auto max-h-[70dvh] lg:max-h-[calc(100dvh-250px)]">
            <div className="min-w-[1136px]">
              <QuickRegistrationRows
                key={selectedDate}
                elders={quickRows}
                elderMealSourceLabels={elderMealSourceLabels}
                caregiverMealSourceLabels={caregiverMealSourceLabels}
              />
            </div>
          </div>
        </section>

        <SubmitButton
          pendingText="同步中…"
          className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-5xl rounded-xl bg-emerald-600 py-4 text-lg font-bold text-white shadow-lg hover:bg-emerald-700 disabled:opacity-70 xl:hidden"
        >
          ✓ 儲存並同步
        </SubmitButton>
      </form>
    </div>
  );
}

function QuickStat({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: 'green' | 'emerald' | 'blue' | 'purple' | 'orange' | 'amber';
}) {
  const colorClass = {
    green: 'text-green-700',
    emerald: 'text-emerald-700',
    blue: 'text-blue-700',
    purple: 'text-purple-700',
    orange: 'text-orange-700',
    amber: 'text-amber-700',
  }[color];

  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-1.5 text-center">
      <div className="text-xs font-bold text-gray-500">{label}</div>
      <div className={`text-lg font-black leading-6 ${colorClass}`}>{value}</div>
    </div>
  );
}

function countStatuses(statuses: Map<string, QuickSlotStatus>, target: QuickSlotStatus) {
  let count = 0;
  for (const status of statuses.values()) {
    if (status === target) count += 1;
  }
  return count;
}

function countMonthlyBd03Trips(
  trips: {
    elderId: string | null;
    direction: string;
    notes: string | null;
    date: Date;
  }[],
  selectedDate: string
) {
  const tripCounts = new Map<string, number>();
  for (const trip of trips) {
    if (!trip.elderId || formatDate(trip.date) === selectedDate) continue;
    if (trip.direction === 'pickup' || trip.direction === 'dropoff') {
      if (isQuickElderTransportTrip(trip.notes, trip.elderId, trip.direction)) {
        tripCounts.set(trip.elderId, (tripCounts.get(trip.elderId) ?? 0) + 1);
      }
    }
  }
  return tripCounts;
}
