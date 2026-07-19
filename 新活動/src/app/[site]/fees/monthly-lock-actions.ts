'use server';

import { revalidatePath } from 'next/cache';
import { canAccessSite } from '@/lib/auth';
import {
  MONTHLY_LOCK_CATEGORY,
  MONTHLY_LOCK_REQUEST_CATEGORY,
  buildMonthlyChangeRequestMarker,
  buildMonthlyLockDescription,
  buildMonthlyLockMarker,
  buildMonthlyLockTitle,
  canManageMonthlyLocks,
  formatMonthlyLockScopeLabel,
  normalizeMonthlyLockScopes,
  validateMonthKey,
  type MonthlyLockScope,
} from '@/lib/monthly-lock';
import { getActiveMonthlyLock } from '@/lib/monthly-lock-server';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function requireLockManager(user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canManageMonthlyLocks(user.role)) throw new Error('只有管理員可以鎖定或解除月結資料');
}

export async function lockMonthlyData(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  requireLockManager(user);

  const month = validateMonthKey(String(formData.get('month') || ''));
  const scopes = normalizeMonthlyLockScopes(formData.getAll('scopes').map(String));
  const note = String(formData.get('note') || '').trim();

  const existing = await getActiveMonthlyLock(siteId, month);
  if (existing) throw new Error(`${month} 已經鎖定，不需要重複鎖定`);

  await prisma.trackingItem.create({
    data: {
      siteId,
      title: buildMonthlyLockTitle(month),
      category: MONTHLY_LOCK_CATEGORY,
      description: buildMonthlyLockDescription({
        siteId,
        month,
        scopes,
        lockedBy: user.name,
        note,
      }),
      progress: 100,
      status: 'in_progress',
    },
  });

  revalidatePath(`/${siteId}/fees`);
  revalidatePath(`/${siteId}/tracking`);
}

export async function unlockMonthlyData(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  requireLockManager(user);

  const month = validateMonthKey(String(formData.get('month') || ''));
  const lock = await prisma.trackingItem.findFirst({
    where: {
      siteId,
      category: MONTHLY_LOCK_CATEGORY,
      status: { in: ['pending', 'in_progress'] },
      description: { contains: buildMonthlyLockMarker(siteId, month) },
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!lock) throw new Error(`${month} 尚未鎖定`);

  await prisma.trackingItem.update({
    where: { id: lock.id },
    data: {
      status: 'done',
      description: `${lock.description || buildMonthlyLockMarker(siteId, month)}\n解除鎖定人：${user.name}\n解除原因：${String(
        formData.get('reason') || ''
      ).trim() || '未填寫'}`,
    },
  });

  revalidatePath(`/${siteId}/fees`);
  revalidatePath(`/${siteId}/tracking`);
}

export async function requestMonthlyLockedChange(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const month = validateMonthKey(String(formData.get('month') || ''));
  const scope = String(formData.get('scope') || 'finance') as MonthlyLockScope;
  const targetId = String(formData.get('targetId') || 'manual').trim() || 'manual';
  const reason = String(formData.get('reason') || '').trim();
  if (!reason) throw new Error('請填寫修改原因');

  const lock = await getActiveMonthlyLock(siteId, month, scope);
  if (!lock) throw new Error(`${month} 尚未鎖定 ${formatMonthlyLockScopeLabel(scope)}，不需提出鎖定修改申請`);

  const marker = buildMonthlyChangeRequestMarker(siteId, month, scope, targetId);
  const existing = await prisma.trackingItem.findFirst({
    where: {
      siteId,
      category: MONTHLY_LOCK_REQUEST_CATEGORY,
      status: { in: ['pending', 'in_progress'] },
      description: { contains: marker },
    },
  });

  if (!existing) {
    await prisma.trackingItem.create({
      data: {
        siteId,
        title: `月結修改申請｜${month}｜${formatMonthlyLockScopeLabel(scope)}`,
        category: MONTHLY_LOCK_REQUEST_CATEGORY,
        description: [
          marker,
          `鎖定月份：${month}`,
          `修改範圍：${formatMonthlyLockScopeLabel(scope)}`,
          `目標資料：${targetId}`,
          `申請人：${user.name}`,
          `申請原因：${reason}`,
          '狀態：待主管審核',
        ].join('\n'),
        progress: 0,
        status: 'pending',
      },
    });
  }

  revalidatePath(`/${siteId}/fees`);
  revalidatePath(`/${siteId}/tracking`);
}
