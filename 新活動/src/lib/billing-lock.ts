import type { Prisma } from '@prisma/client';
import { driverPayWeekStart } from './driver-weekly-line';

/**
 * 快速登記、司機趟次、週薪確認、活動出席更正與 BD03 重算都以據點為單位排隊，鎖到之後才讀現況。
 * 交易用預設的 READ COMMITTED：拿到鎖之後的查詢才看得到前一位剛寫完的資料。
 */
export async function lockSiteBilling(tx: Prisma.TransactionClient, siteId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`billing:${siteId}`}))`;
}

export const BILLING_TX = { maxWait: 10_000, timeout: 30_000 };

/** 這一天是否已在司機確認的週薪單內。週末併入下一週的單；改版前確認的單沒有週末，不鎖週末。 */
export async function isDriverWeekConfirmed(tx: Prisma.TransactionClient, siteId: string, date: Date) {
  const confirmed = await tx.driverWeeklyStatement.findMany({
    where: { siteId, status: 'confirmed', weekStart: driverPayWeekStart(date) },
    select: { summaryJson: true },
  });
  if (date.getUTCDay() % 6 !== 0) return confirmed.length > 0;
  const day = date.toISOString().split('T')[0];
  return confirmed.some(
    ({ summaryJson }) => Array.isArray(summaryJson) && (summaryJson as { date?: string }[]).some((row) => row.date === day)
  );
}
