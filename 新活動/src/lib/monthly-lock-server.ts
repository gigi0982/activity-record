import { prisma } from '@/lib/prisma';
import {
  MONTHLY_LOCK_CATEGORY,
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
  createdAt: Date;
};

export async function getActiveMonthlyLock(siteId: string, month: string, scope?: MonthlyLockScope) {
  const normalizedMonth = validateMonthKey(month);
  const lock = await prisma.trackingItem.findFirst({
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
    createdAt: lock.createdAt,
  } satisfies ActiveMonthlyLock;
}

export async function assertDateNotMonthlyLocked(siteId: string, date: Date, scope: MonthlyLockScope) {
  const month = dateToMonthKey(date);
  const lock = await getActiveMonthlyLock(siteId, month, scope);
  if (!lock) return;

  throw new Error(
    `${month} 已月結鎖定（${formatMonthlyLockScopeLabel(scope)}），不可新增、修改或刪除。請至月結報表提出修改申請。`
  );
}
