import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Zap } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import {
  AM_LABEL,
  PM_LABEL,
  QUICK_AUTO_CREATED_BY,
  QUICK_AUTO_DRIVER_NOTE,
  type QuickSlotStatus,
  getQuickParticipantStatus,
  hasQuickMarker,
  isQuickElderTransportTrip,
} from '@/lib/quick-registration';
import { calculateBd03Usage, BD03_TRANSPORT_UNIT_FEE } from '@/lib/transport-billing';
import { formatDate, getMonthRange, todayTW } from '@/lib/utils';
import { SubmitButton } from '@/components/SubmitButton';
import { QuickRegistrationRows, type QuickRegistrationRow } from './QuickRegistrationRows';
import { saveQuickAttendance } from './actions';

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

  const [elders, activities, driverTrips, monthlyDriverTrips, autoFinanceRecords] = await Promise.all([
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
  ]);

  const amStatuses = buildSlotStatusMap(activities, AM_LABEL);
  const pmStatuses = buildSlotStatusMap(activities, PM_LABEL);
  const amAttendees = new Set(amStatuses.keys());
  const pmAttendees = new Set(pmStatuses.keys());
  const nonBillingCount =
    countStatuses(amStatuses, 'unpaid') +
    countStatuses(amStatuses, 'pending') +
    countStatuses(pmStatuses, 'unpaid') +
    countStatuses(pmStatuses, 'pending');
  const pickupElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'pickup' &&
          trip.elderId &&
          (hasQuickMarker(trip.notes, trip.elderId, 'pickup') ||
            (!trip.notes?.includes('[quick:') && !trip.notes?.includes('外傭')))
      )
      .map((trip) => trip.elderId as string)
  );
  const dropoffElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'dropoff' &&
          trip.elderId &&
          (hasQuickMarker(trip.notes, trip.elderId, 'dropoff') ||
            (!trip.notes?.includes('[quick:') && !trip.notes?.includes('外傭')))
      )
      .map((trip) => trip.elderId as string)
  );
  const caregiverPickupElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'pickup' &&
          trip.elderId &&
          hasQuickMarker(trip.notes, trip.elderId, 'caregiverPickup')
      )
      .map((trip) => trip.elderId as string)
  );
  const caregiverDropoffElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'dropoff' &&
          trip.elderId &&
          hasQuickMarker(trip.notes, trip.elderId, 'caregiverDropoff')
      )
      .map((trip) => trip.elderId as string)
  );
  const mealElders = new Set(
    elders
      .filter((elder) =>
        autoFinanceRecords.some((record) => hasQuickMarker(record.description, elder.id, 'meal'))
      )
      .map((elder) => elder.id)
  );
  const caregiverMealElders = new Set(
    elders
      .filter((elder) =>
        autoFinanceRecords.some((record) =>
          hasQuickMarker(record.description, elder.id, 'caregiverMeal')
        )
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
  const baseMonthlyBd03Trips = countMonthlyBd03Trips(monthlyDriverTrips, selectedDate);
  const quickRows: QuickRegistrationRow[] = elders.map((elder) => ({
    id: elder.id,
    name: elder.name,
    isSelfFunded: elder.isSelfFunded,
    isForeign: elder.isForeign,
    welfareStatus: elder.welfareStatus,
    bd03Quota: elder.bd03Quota === null ? null : Number(elder.bd03Quota),
    baseBd03Used: calculateBd03Usage(
      baseMonthlyBd03Trips.get(elder.id) ?? 0,
      BD03_TRANSPORT_UNIT_FEE
    ),
    defaultAmStatus: amStatuses.get(elder.id) ?? '',
    defaultPmStatus: pmStatuses.get(elder.id) ?? '',
    defaultPickup: pickupElders.has(elder.id),
    defaultDropoff: dropoffElders.has(elder.id),
    defaultCaregiverPickup: caregiverPickupElders.has(elder.id),
    defaultCaregiverDropoff: caregiverDropoffElders.has(elder.id),
    defaultMeal: mealElders.has(elder.id),
    defaultCaregiverMeal: caregiverMealElders.has(elder.id),
    defaultSelfAM: selfAMElders.has(elder.id),
    defaultSelfPM: selfPMElders.has(elder.id),
  }));

  async function action(formData: FormData) {
    'use server';
    await saveQuickAttendance(siteId, formData);
  }

  return (
    <div className="safe-area-x mx-auto max-w-[1500px] py-3 pb-24">
      <Link
        href={`/${siteId}`}
        className="mb-3 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      {sp.saved === '1' && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-base font-semibold text-emerald-700">
          <CheckCircle2 className="w-4 h-4" />
          已同步活動紀錄、月結收支與司機趟次。
        </div>
      )}

      <form action={action} className="space-y-3">
        <section className="sticky top-0 z-30 rounded-2xl border border-blue-100 bg-white/95 p-3 shadow-md shadow-blue-100/50 backdrop-blur">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="rounded-xl bg-blue-600 px-4 py-3 text-white xl:w-64">
              <div className="text-sm font-medium opacity-90">{selectedDate}</div>
              <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold">
                <Zap className="h-6 w-6" />
                快速登打
              </h1>
            </div>

            <label className="block flex-1">
              <span className="mb-1 block text-sm font-bold text-gray-700">日期</span>
              <input
                type="date"
                name="date"
                defaultValue={selectedDate}
                required
                className="w-full rounded-xl border border-gray-300 px-4 py-3 text-lg font-semibold"
              />
            </label>
            <label className="block flex-1">
              <span className="mb-1 block text-sm font-bold text-gray-700">上午活動主題</span>
              <input
                name="topicAM"
                defaultValue="快速活動"
                className="w-full rounded-xl border border-gray-300 px-4 py-3 text-lg font-semibold"
              />
            </label>
            <label className="block flex-1">
              <span className="mb-1 block text-sm font-bold text-gray-700">下午活動主題</span>
              <input
                name="topicPM"
                defaultValue="快速活動"
                className="w-full rounded-xl border border-gray-300 px-4 py-3 text-lg font-semibold"
              />
            </label>
            <SubmitButton
              pendingText="同步中…"
              className="hidden min-h-14 rounded-xl bg-emerald-600 px-6 text-lg font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-70 xl:inline-flex xl:items-center xl:justify-center"
            >
              ✓ 儲存同步
            </SubmitButton>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 lg:grid-cols-6">
            <QuickStat label="上午" value={`${amAttendees.size} 人`} color="green" />
            <QuickStat label="下午" value={`${pmAttendees.size} 人`} color="emerald" />
            <QuickStat label="長者車" value={`${pickupElders.size + dropoffElders.size} 趟`} color="blue" />
            <QuickStat
              label="外傭車"
              value={`${caregiverPickupElders.size + caregiverDropoffElders.size} 趟`}
              color="purple"
            />
            <QuickStat label="用餐" value={`${mealElders.size + caregiverMealElders.size} 份`} color="orange" />
            <QuickStat label="欠卡/暫存" value={`${nonBillingCount} 人次`} color="amber" />
          </div>

          <details className="mt-2 rounded-xl border border-amber-100 bg-amber-50 px-4 py-2 text-base text-amber-800">
            <summary className="cursor-pointer font-bold">登記提醒與連動規則</summary>
            <p className="mt-2">
              「實到」會更新活動參與者並可產生餐費、自費活動費、交通自付額、外傭費用與駕駛薪資；
              「欠卡 / 暫存」只帶入活動紀錄，不產生任何收費或車趟薪資。
            </p>
          </details>
        </section>

        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
            <div>
              <h2 className="text-xl font-bold text-gray-900">長者登記清單</h2>
              <p className="text-sm text-gray-500">表格可左右與上下捲動；姓名與 BD03 欄會固定，方便連續登打。</p>
            </div>
            <div className="rounded-full bg-gray-100 px-3 py-1 text-sm font-semibold text-gray-600">
              共 {quickRows.length} 位
            </div>
          </div>
          <div className="overflow-auto lg:max-h-[calc(100vh-330px)]">
            <div className="min-w-[1180px]">
              <QuickRegistrationRows elders={quickRows} />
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
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-2 text-center">
      <div className="text-sm font-bold text-gray-500">{label}</div>
      <div className={`text-xl font-black leading-7 ${colorClass}`}>{value}</div>
    </div>
  );
}

function buildSlotStatusMap(
  activities: {
    time: string | null;
    participants: { elderId: string; notes: string | null }[];
  }[],
  time: string
) {
  const statuses = new Map<string, QuickSlotStatus>();
  for (const activity of activities) {
    if (activity.time !== time) continue;
    for (const participant of activity.participants) {
      statuses.set(participant.elderId, getQuickParticipantStatus(participant.notes) ?? 'regular');
    }
  }
  return statuses;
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
