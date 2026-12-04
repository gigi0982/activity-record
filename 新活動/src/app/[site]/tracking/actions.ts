'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';
import { MONTHLY_LOCK_CATEGORY } from '@/lib/monthly-lock';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

// 月結鎖的狀態就存在追蹤事項裡；一般追蹤作業一律不得新增、更新或刪除它。
function assertNotMonthlyLock(category: string | null) {
  if (category?.trim() === MONTHLY_LOCK_CATEGORY) {
    throw new Error('月結鎖定只能由管理員在月結報表鎖定或解除');
  }
}

export async function createTracking(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const title = String(formData.get('title') || '').trim();
  if (!title) throw new Error('標題為必填');
  const due = String(formData.get('dueDate') || '');
  const category = String(formData.get('category') || '') || null;
  assertNotMonthlyLock(category);
  await prisma.trackingItem.create({
    data: {
      siteId,
      title,
      description: String(formData.get('description') || '') || null,
      category,
      dueDate: due ? new Date(due) : null,
    },
  });
  revalidatePath(`/${siteId}/tracking`);
}

export async function updateTrackingProgress(siteId: string, id: string, progress: number) {
  const user = await requireUser();
  guard(siteId, user);
  const t = await prisma.trackingItem.findUnique({ where: { id } });
  if (!t || t.siteId !== siteId) throw new Error('NOT_FOUND');
  assertNotMonthlyLock(t.category);
  const status = progress >= 100 ? 'done' : progress > 0 ? 'in_progress' : 'pending';
  await prisma.trackingItem.update({
    where: { id },
    data: { progress, status },
  });
  revalidatePath(`/${siteId}/tracking`);
}

export async function deleteTracking(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const t = await prisma.trackingItem.findUnique({ where: { id } });
  if (!t || t.siteId !== siteId) throw new Error('NOT_FOUND');
  assertNotMonthlyLock(t.category);
  await prisma.trackingItem.delete({ where: { id } });
  await writeAuditLog({
    action: 'tracking.delete',
    siteId,
    targetType: 'trackingItem',
    targetId: id,
    user,
    metadata: {
      title: t.title,
      category: t.category,
      status: t.status,
      progress: t.progress,
      dueDate: t.dueDate,
    },
    severity: 'warning',
  });
  revalidatePath(`/${siteId}/tracking`);
}
