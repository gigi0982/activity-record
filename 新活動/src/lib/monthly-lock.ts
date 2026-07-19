import type { UserRole } from '@prisma/client';

export const MONTHLY_LOCK_CATEGORY = '月結鎖定';
export const MONTHLY_LOCK_REQUEST_CATEGORY = '月結修改申請';

export const MONTHLY_LOCK_SCOPES = [
  'activities',
  'finance',
  'driverTrips',
  'quickRegistration',
] as const;

export type MonthlyLockScope = (typeof MONTHLY_LOCK_SCOPES)[number];

export type MonthlyLockMeta = {
  siteId: string;
  month: string;
  scopes: MonthlyLockScope[];
  lockedBy: string;
  note: string;
};

const SCOPE_LABELS: Record<MonthlyLockScope, string> = {
  activities: '活動紀錄',
  finance: '收支/費用資料',
  driverTrips: '司機趟次',
  quickRegistration: '快速登錄',
};

export function validateMonthKey(month: string) {
  const normalized = month.trim();
  const match = /^(\d{4})-(\d{2})$/.exec(normalized);
  if (!match) throw new Error('月份格式錯誤，請使用 YYYY-MM');
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) throw new Error('月份格式錯誤，月份需介於 01 到 12');
  return normalized;
}

export function dateToMonthKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function isDateInLockedMonth(date: Date, month: string) {
  return dateToMonthKey(date) === validateMonthKey(month);
}

export function buildMonthlyLockMarker(siteId: string, month: string) {
  return `[monthlyLock:${siteId}:${validateMonthKey(month)}]`;
}

export function buildMonthlyLockTitle(month: string) {
  return `月結鎖定｜${validateMonthKey(month)}`;
}

export function formatMonthlyLockScopeLabel(scope: string) {
  return SCOPE_LABELS[scope as MonthlyLockScope] ?? scope;
}

export function canManageMonthlyLocks(role: UserRole) {
  return role === 'superAdmin' || role === 'financeAdmin' || role === 'siteAdmin';
}

export function normalizeMonthlyLockScopes(scopes: string[]) {
  const allowed = new Set<string>(MONTHLY_LOCK_SCOPES);
  const normalized = scopes.filter((scope): scope is MonthlyLockScope => allowed.has(scope));
  return normalized.length > 0 ? normalized : [...MONTHLY_LOCK_SCOPES];
}

export function buildMonthlyLockDescription(meta: MonthlyLockMeta) {
  return [
    buildMonthlyLockMarker(meta.siteId, meta.month),
    `鎖定月份：${validateMonthKey(meta.month)}`,
    `鎖定範圍：${meta.scopes.join(',')}`,
    `鎖定人：${meta.lockedBy}`,
    `備註：${meta.note || '無'}`,
  ].join('\n');
}

export function parseMonthlyLockDescription(description: string | null | undefined): MonthlyLockMeta | null {
  if (!description) return null;
  const marker = description.match(/\[monthlyLock:([^:\]]+):(\d{4}-\d{2})\]/);
  if (!marker) return null;
  const scopesLine = description.match(/鎖定範圍：([^\n]+)/)?.[1] ?? '';
  const lockedBy = description.match(/鎖定人：([^\n]+)/)?.[1]?.trim() ?? '';
  const note = description.match(/備註：([^\n]+)/)?.[1]?.trim() ?? '';
  return {
    siteId: marker[1],
    month: marker[2],
    scopes: normalizeMonthlyLockScopes(scopesLine.split(',').map((scope) => scope.trim())),
    lockedBy,
    note: note === '無' ? '' : note,
  };
}

export function buildMonthlyChangeRequestMarker(siteId: string, month: string, scope: MonthlyLockScope, targetId: string) {
  return `[monthlyChangeRequest:${siteId}:${validateMonthKey(month)}:${scope}:${targetId}]`;
}
