import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { lockSiteBilling } from '@/lib/billing-lock';
import {
  MONTHLY_LOCK_CATEGORY,
  type MonthlyBillingBasis,
  type MonthlyLockScope,
  buildMonthlyLockMarker,
  dateToMonthKey,
  formatMonthlyLockScopeLabel,
  parseMonthlyLockDescription,
  validateMonthKey,
} from '@/lib/monthly-lock';

export type ActiveMonthlyLock = {
  id: string;
  month: string;
  scopes: MonthlyLockScope[];
  lockedBy: string;
  note: string;
  billingBasis?: MonthlyBillingBasis;
  createdAt: Date;
};

export async function getActiveMonthlyLock(
  siteId: string,
  month: string,
  scope?: MonthlyLockScope,
  db: Prisma.TransactionClient = prisma
) {
  const normalizedMonth = validateMonthKey(month);
  const lock = await db.trackingItem.findFirst({
    where: {
      siteId,
      category: MONTHLY_LOCK_CATEGORY,
      status: { in: ['pending', 'in_progress'] },
      description: { contains: buildMonthlyLockMarker(siteId, normalizedMonth) },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!lock) return null;
  const meta = parseMonthlyLockDescription(lock.description);
  if (!meta) return null;
  if (scope && !meta.scopes.includes(scope)) return null;

  return {
    id: lock.id,
    month: meta.month,
    scopes: meta.scopes,
    lockedBy: meta.lockedBy,
    note: meta.note,
    billingBasis: meta.billingBasis,
    createdAt: lock.createdAt,
  } satisfies ActiveMonthlyLock;
}

/**
 * 一定要在寫入的那個交易裡呼叫：先和「鎖定本月資料」排同一個據點鎖再查，
 * 檢查通過到寫入提交之間，月結插不進來。
 */
export async function assertDateNotMonthlyLocked(
  tx: Prisma.TransactionClient,
  siteId: string,
  date: Date,
  scope: MonthlyLockScope
) {
  await lockSiteBilling(tx, siteId);
  const month = dateToMonthKey(date);
  const lock = await getActiveMonthlyLock(siteId, month, scope, tx);
  if (!lock) return;

  throw new Error(
    `${month} 已月結鎖定（${formatMonthlyLockScopeLabel(scope)}），不可新增、修改或刪除。請至月結報表提出修改申請。`
  );
}
