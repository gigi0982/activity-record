import type { Prisma } from '@prisma/client';
import { getBd03QuotasForMonth } from '@/lib/bd03-quota-server';
import type { MonthlyBillingBasis } from '@/lib/monthly-lock';
import { getActiveMonthlyLock } from '@/lib/monthly-lock-server';
import { QUICK_AUTO_CREATED_BY, QUICK_AUTO_DRIVER_NOTE, isQuickElderTransportTrip, quickMarker } from '@/lib/quick-registration';
import { recalcLaterTransportCharges, normalizeWelfareStatusHistory } from '@/lib/transport-billing';
import { formatDate, getMonthRange } from '@/lib/utils';

type MonthQuota = { elderId: string; siteId: string; month: string; quota: number | null };

const rocYearMonthToMonth = (yyymm: number) => `${Math.floor(yyymm / 100) + 1911}-${String(yyymm % 100).padStart(2, '0')}`;

async function quotaOf(tx: Prisma.TransactionClient, elderId: string, month: string) {
  const elder = await tx.elder.findUniqueOrThrow({ where: { id: elderId }, select: { id: true, bd03Quota: true } });
  return (await getBd03QuotasForMonth([elder], month, tx)).get(elderId) ?? null;
}

/** 匯入額度前呼叫：記下起始年月之後、已有快速登記車趟的每個長者月份目前適用的額度。 */
export async function snapshotTransportQuotas(tx: Prisma.TransactionClient, fromByElder: Map<string, number>) {
  const snapshot: MonthQuota[] = [];
  for (const [elderId, yyymm] of fromByElder) {
    const trips = await tx.driverTrip.findMany({
      where: { elderId, date: { gte: getMonthRange(rocYearMonthToMonth(yyymm)).start }, notes: { startsWith: QUICK_AUTO_DRIVER_NOTE } },
      select: { siteId: true, date: true },
    });
    const months = new Map(trips.map((trip) => [formatDate(trip.date).slice(0, 7), trip.siteId]));
    for (const [month, siteId] of months) snapshot.push({ elderId, siteId, month, quota: await quotaOf(tx, elderId, month) });
  }
  return snapshot;
}

/** 匯入額度後呼叫：額度有變的月份重算快速登記的交通自付額；已月結鎖定的月份不動，回報給使用者。 */
export async function recalcChangedTransportCharges(tx: Prisma.TransactionClient, before: MonthQuota[]) {
  let updated = 0;
  const lockedMonths: string[] = [];
  for (const { elderId, siteId, month, quota: oldQuota } of before) {
    const quota = await quotaOf(tx, elderId, month);
    if (quota === oldQuota) continue;
    const elder = await tx.elder.findUniqueOrThrow({
      where: { id: elderId },
      select: { name: true, welfareStatus: true, welfareStatusHistory: true },
    });
    if (await getActiveMonthlyLock(siteId, month, 'finance', tx)) {
      lockedMonths.push(`${elder.name} ${month}`);
      continue;
    }
    updated += await recalcElderMonth(tx, { id: elderId, ...elder }, siteId, month, quota);
  }
  return { updated, lockedMonths };
}

/**
 * 解除收支月結後呼叫：鎖定期間的額度異動沒有改帳，而繳款檔解鎖後就改用現值，帳上要一起更正。
 * 鎖定時傳入即將凍結的 basis：主檔修改不排帳務鎖，重讀一次可能讀到和快照不同的額度或身分別。
 */
export async function recalcMonthTransportCharges(
  tx: Prisma.TransactionClient,
  siteId: string,
  month: string,
  basis: MonthlyBillingBasis = {}
) {
  const range = getMonthRange(month);
  const riders = await tx.elder.findMany({
    where: {
      driverTrips: { some: { siteId, date: { gte: range.start, lt: range.end }, notes: { startsWith: QUICK_AUTO_DRIVER_NOTE } } },
    },
    select: { id: true, name: true, welfareStatus: true, welfareStatusHistory: true },
  });
  for (const rider of riders) {
    const frozen = basis[rider.id];
    // 鎖定當下只凍結了單一身份別，沒有逐日紀錄：沿用鎖定時的做法，不補切換歷史。
    await recalcElderMonth(
      tx,
      frozen ? { ...rider, welfareStatus: frozen.welfareStatus, welfareStatusHistory: null } : rider,
      siteId,
      month,
      frozen ? frozen.quota : await quotaOf(tx, rider.id, month)
    );
  }
}

/** 依指定額度重算一位長者一個月的快速登記交通自付額（金額與說明），回傳改到的筆數。 */
async function recalcElderMonth(
  tx: Prisma.TransactionClient,
  elder: { id: string; name: string; welfareStatus: string | null; welfareStatusHistory?: unknown },
  siteId: string,
  month: string,
  quota: number | null
) {
  const range = getMonthRange(month);
  const date = { gte: range.start, lt: range.end };
  const [trips, records] = await Promise.all([
    tx.driverTrip.findMany({
      where: { siteId, elderId: elder.id, date, notes: { startsWith: QUICK_AUTO_DRIVER_NOTE } },
      select: { direction: true, notes: true, date: true },
    }),
    tx.financeRecord.findMany({
      where: { siteId, date, createdBy: QUICK_AUTO_CREATED_BY, category: '交通自付額', description: { contains: `[quick:${elder.id}:` } },
      select: { id: true, date: true, description: true, amount: true },
    }),
  ]);
  const lines = recalcLaterTransportCharges({
    elderName: elder.name,
    welfareStatus: elder.welfareStatus,
    welfareStatusHistory: normalizeWelfareStatusHistory(elder.welfareStatusHistory),
    quota,
    tripsBefore: 0,
    trips: trips.flatMap((trip) =>
      (trip.direction === 'pickup' || trip.direction === 'dropoff') && isQuickElderTransportTrip(trip.notes, elder.id, trip.direction)
        ? [{ date: formatDate(trip.date), direction: trip.direction as 'pickup' | 'dropoff' }]
        : []
    ),
    markerFor: (direction) => quickMarker(elder.id, direction),
  });
  let updated = 0;
  for (const line of lines) {
    const record = records.find(
      (candidate) => formatDate(candidate.date) === line.date && candidate.description?.includes(quickMarker(elder.id, line.direction))
    );
    // 金額沒變、剩餘額度說明變了也要寫回。
    if (record && (Number(record.amount) !== line.amount || record.description !== line.description)) {
      await tx.financeRecord.update({ where: { id: record.id }, data: { amount: line.amount, description: line.description } });
      updated += 1;
    }
  }
  return updated;
}
