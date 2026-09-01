'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { canAccessSite } from '@/lib/auth';
import { requireUser } from '@/lib/session';
import { parseDateInput } from '@/lib/date-utils';
import { getSiteNoticeBundle } from '@/lib/site-notices';
import { isValidReminderKey } from '@/lib/reminder-dismissals';
import { writeAuditLog } from '@/lib/audit-log';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId) || user.role === 'staff') throw new Error('FORBIDDEN');
}

export async function createSiteNotice(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const title = String(formData.get('title') || '').trim();
  if (!title) throw new Error('公告標題為必填');

  await prisma.siteNotice.create({
    data: {
      siteId,
      title,
      content: String(formData.get('content') || '').trim() || null,
      expiresAt: parseDateInput(String(formData.get('expiresAt') || ''), '公告到期日'),
      createdBy: user.name,
    },
  });

  revalidatePath(`/${siteId}`);
}

export async function deleteSiteNotice(siteId: string, noticeId: string) {
  const user = await requireUser();
  guard(siteId, user);

  const notice = await prisma.siteNotice.findUnique({
    where: { id: noticeId },
    select: { siteId: true },
  });
  if (!notice || notice.siteId !== siteId) throw new Error('公告不存在');

  await prisma.siteNotice.update({
    where: { id: noticeId },
    data: { isActive: false },
  });

  revalidatePath(`/${siteId}`);
}

export async function dismissReminder(
  siteId: string,
  reminderKey: string,
  mode: 'acknowledge' | 'later'
) {
  const user = await requireUser();
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
  if (!isValidReminderKey(reminderKey)) throw new Error('提醒格式錯誤');
  if (mode !== 'acknowledge' && mode !== 'later') throw new Error('提醒操作錯誤');

  const bundle = await getSiteNoticeBundle(siteId);
  if (!bundle.popupItems.some((item) => item.reminderKey === reminderKey)) {
    throw new Error('提醒已更新或不存在');
  }

  const dismissedUntil = mode === 'later' ? new Date(Date.now() + 86_400_000) : null;
  await prisma.reminderDismissal.upsert({
    where: { userId_siteId_reminderKey: { userId: user.id, siteId, reminderKey } },
    create: { userId: user.id, siteId, reminderKey, dismissedUntil },
    update: { dismissedUntil },
  });

  await writeAuditLog({
    action: `reminder.${mode}`,
    siteId,
    targetType: 'reminder',
    targetId: reminderKey,
    user,
    metadata: { dismissedUntil },
  });
  revalidatePath(`/${siteId}`, 'layout');
}
