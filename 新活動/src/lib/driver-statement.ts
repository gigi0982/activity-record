import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { BILLING_TX, lockSiteBilling } from '@/lib/billing-lock';
import { syncDriverDailyExpense } from '@/lib/driver-expense';
import { getActiveMonthlyLock } from '@/lib/monthly-lock-server';
import { pushLineMessages } from '@/lib/line';
import {
  buildDriverWeeklyDetailMessages,
  buildDriverWeeklySummary,
  driverPayPeriodStart,
  driverPeriodLabel,
  getDriverSalaryRates,
  getPublicAppUrl,
} from '@/lib/driver-weekly-line';
import type { DriverWeeklyDaySummary, DriverWeeklyTripDetail } from '@/lib/driver-weekly-line';
import {
  DRIVER_RESPONSE_RULES,
  classifyLinePushError,
  driverSendNote,
  driverStatementFingerprint,
  type DriverPayResponse,
} from '@/lib/driver-statement-state';

// 修正前可能留下多張已確認單：一律以最早確認的那張為準。
const CONFIRMED_ORDER = [{ respondedAt: 'asc' as const }, { sentAt: 'asc' as const }];

/** 薪資單當時存下的金額與明細。 */
export function driverStatementContent(statement: { totalFee: unknown; summaryJson: unknown; detailJson: unknown }) {
  const asRows = <T,>(value: unknown) => (Array.isArray(value) ? (value as T[]) : []);
  return {
    totalFee: Number(statement.totalFee),
    days: asRows<DriverWeeklyDaySummary>(statement.summaryJson),
    details: asRows<DriverWeeklyTripDetail>(statement.detailJson),
  };
}

/**
 * 建立本週發送紀錄（待送）；上次明確失敗的紀錄沿用同一個連結重送。
 * 這位司機本週已確認過時回傳原薪資單（重送），不另開新單。
 */
export async function prepareDriverStatement(
  input: {
    siteId: string;
    recipientId: string;
    weekStart: Date;
    weekEnd: Date;
    summary: { totalFee: number; days: DriverWeeklyDaySummary[]; details: DriverWeeklyTripDetail[] };
  },
  db: Prisma.TransactionClient = prisma
) {
  const { siteId, recipientId, weekStart, weekEnd, summary } = input;
  const confirmed = await db.driverWeeklyStatement.findFirst({
    where: { siteId, recipientId, weekStart, status: 'confirmed' },
    orderBy: CONFIRMED_ORDER,
  });
  if (confirmed) return confirmed;
  const data = {
    weekEnd,
    totalFee: summary.totalFee,
    summaryJson: summary.days,
    detailJson: summary.details,
    responseNote: driverSendNote('pending', '尚未收到 LINE 回應'),
    sentAt: new Date(),
  };
  const previous = await db.driverWeeklyStatement.findFirst({
    where: { siteId, recipientId, weekStart, status: 'sent', responseNote: { startsWith: '[send:failed]' } },
    orderBy: { sentAt: 'desc' },
    select: { id: true },
  });
  return previous
    ? db.driverWeeklyStatement.update({ where: { id: previous.id }, data })
    : db.driverWeeklyStatement.create({
        data: { ...data, siteId, recipientId, weekStart, token: crypto.randomUUID() },
      });
}

/** 推播並記錄結果。紀錄一律保留：失敗可補送，結果不明可核對。 */
export async function deliverDriverStatement(statementId: string, lineUserId: string, messages: unknown[]) {
  // 司機若已回覆（status 已改變）就不要覆蓋回覆內容。
  const where = { id: statementId, status: 'sent' as const };
  try {
    await pushLineMessages(lineUserId, messages, 'driver');
  } catch (error) {
    console.error('Driver statement push failed:', error);
    const state = classifyLinePushError(error);
    const detail =
      state === 'failed' ? 'LINE 拒收，可重新發送' : 'LINE 沒有明確回應，請向司機確認後再決定是否重送';
    await prisma.driverWeeklyStatement.updateMany({ where, data: { responseNote: driverSendNote(state, detail) } });
    return { state, error };
  }
  await prisma.driverWeeklyStatement.updateMany({ where, data: { responseNote: null } });
  return { state: 'accepted' as const, error: null };
}

/**
 * 該週（上週六～本週五）的薪資：已有司機確認的週沿用確認當時的金額與明細，
 * 之後調整費率或保底只影響尚未確認的週。
 */
export async function getDriverWeekSummary(siteId: string, weekStart: Date, db: Prisma.TransactionClient = prisma) {
  const confirmed = await db.driverWeeklyStatement.findMany({
    where: { siteId, weekStart, status: 'confirmed' },
    orderBy: CONFIRMED_ORDER,
  });
  if (confirmed.length > 0) {
    return {
      ...driverStatementContent(confirmed[0]),
      rates: undefined,
      confirmedTotals: [...new Set(confirmed.map((statement) => Number(statement.totalFee)))],
    };
  }
  const weekEnd = new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + 5));
  const [trips, site] = await Promise.all([
    db.driverTrip.findMany({
      where: { siteId, date: { gte: driverPayPeriodStart(weekStart), lt: weekEnd } },
      include: { elder: { select: { name: true } } },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    }),
    db.site.findUnique({ where: { id: siteId }, select: { feeRates: true } }),
  ]);
  const rates = getDriverSalaryRates(site?.feeRates);
  return { ...buildDriverWeeklySummary(weekStart, trips, rates), rates, confirmedTotals: [] as number[] };
}

/**
 * 這張薪資單不能確認的原因。'duplicate'＝這位司機本週已確認過另一張；
 * 'stale'＝內容已不是本週有效的薪資（補登／刪除車趟、費率變動，或本週已用另一個金額確認）。
 */
export async function getDriverConfirmBlock(
  statement: {
    status: string;
    siteId: string;
    recipientId: string;
    weekStart: Date;
    totalFee: unknown;
    summaryJson: unknown;
    detailJson: unknown;
  },
  db: Prisma.TransactionClient = prisma
): Promise<'duplicate' | 'stale' | null> {
  if (statement.status === 'confirmed') return null;
  const own = await db.driverWeeklyStatement.count({
    where: { recipientId: statement.recipientId, weekStart: statement.weekStart, status: 'confirmed' },
  });
  if (own > 0) return 'duplicate';
  const current = await getDriverWeekSummary(statement.siteId, statement.weekStart, db);
  return driverStatementFingerprint(driverStatementContent(statement)) === driverStatementFingerprint(current)
    ? null
    : 'stale';
}

/**
 * 日支出是車趟異動當時的費率算的，週薪單用最新費率：確認時重算當週各日的自動薪資支出。
 * 已鎖定收支的月份保留原帳。
 */
async function alignDriverExpenses(tx: Prisma.TransactionClient, siteId: string, days: DriverWeeklyDaySummary[]) {
  for (const day of days) {
    if (day.tripCount === 0 || (await getActiveMonthlyLock(siteId, day.date.slice(0, 7), 'finance', tx))) continue;
    await syncDriverDailyExpense(tx, siteId, new Date(`${day.date}T00:00:00.000Z`));
  }
}

/** 司機回覆。'unchanged'＝目前狀態不允許（什麼都沒改）；其他非 'saved' 的結果見 getDriverConfirmBlock。 */
export async function respondToDriverStatement(
  token: string,
  response: DriverPayResponse
): Promise<'saved' | 'unchanged' | 'stale' | 'duplicate'> {
  const rule = DRIVER_RESPONSE_RULES[response];
  const found = await prisma.driverWeeklyStatement.findUnique({ where: { token }, select: { siteId: true } });
  if (!found) return 'unchanged';
  return prisma.$transaction(async (tx) => {
    // 和車趟異動排隊：核對內容到寫入「已確認」之間，不能有車趟插進來。
    await lockSiteBilling(tx, found.siteId);
    const statement = response === 'confirm' ? await tx.driverWeeklyStatement.findUnique({ where: { token } }) : null;
    const block = statement && (await getDriverConfirmBlock(statement, tx));
    if (block) return block;
    // 本週第一次確認才需要對帳：之後的確認內容相同，費率可能又變了。
    const firstOfWeek =
      statement &&
      (await tx.driverWeeklyStatement.count({
        where: { siteId: statement.siteId, weekStart: statement.weekStart, status: 'confirmed' },
      })) === 0;
    const { count } = await tx.driverWeeklyStatement.updateMany({
      where: { token, status: { in: [...rule.from] }, recipient: { isActive: true } },
      data: { status: rule.status, respondedAt: new Date(), responseNote: rule.note },
    });
    if (count === 0) return 'unchanged';
    if (firstOfWeek) await alignDriverExpenses(tx, statement.siteId, driverStatementContent(statement).days);
    return 'saved';
  }, BILLING_TX);
}

export async function sendDriverWeeklyDetail(token: string) {
  const statement = await prisma.driverWeeklyStatement.findUnique({
    where: { token },
    include: { recipient: true },
  });
  if (!statement || !statement.recipient.isActive) throw new Error('STATEMENT_NOT_FOUND');

  // 讀取據點費率
  const siteData = await prisma.site.findUnique({ where: { id: statement.recipient.siteId }, select: { feeRates: true } });
  const driverRates = getDriverSalaryRates(siteData?.feeRates);

  const weekLabel = driverPeriodLabel(statement.weekStart, statement.weekEnd, driverStatementContent(statement).days);
  const baseUrl = getPublicAppUrl();
  const days = Array.isArray(statement.summaryJson) ? (statement.summaryJson as never[]) : [];
  await pushLineMessages(
    statement.recipient.lineUserId,
    buildDriverWeeklyDetailMessages({
      weekLabel,
      totalFee: Number(statement.totalFee),
      details: Array.isArray(statement.detailJson) ? (statement.detailJson as never[]) : [],
      confirmUrl: `${baseUrl}/driver-pay/${statement.token}?action=confirm`,
      issueUrl: `${baseUrl}/driver-pay/${statement.token}?action=issue`,
      detailUrl: `${baseUrl}/driver-pay/${statement.token}`,
      days,
      rates: driverRates,
    }),
    'driver'
  );

  await prisma.driverWeeklyStatement.update({
    where: { id: statement.id },
    data: { detailSentAt: new Date() },
  });
}
