'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createSchedule(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const weekday = Number(formData.get('weekday'));
  const timeSlot = String(formData.get('timeSlot') || '').trim();
  const topic = String(formData.get('topic') || '').trim();
  const leader = String(formData.get('leader') || '').trim() || null;
  if (isNaN(weekday) || !timeSlot || !topic) throw new Error('必填欄位不可空白');
  await prisma.schedule.create({
    data: { siteId, weekday, timeSlot, topic, leader },
  });
  revalidatePath(`/${siteId}/schedule`);
}

export async function deleteSchedule(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const schedule = await prisma.schedule.findUnique({ where: { id } });
  if (!schedule || schedule.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.schedule.delete({ where: { id } });
  await writeAuditLog({
    action: 'schedule.delete',
    siteId,
    targetType: 'schedule',
    targetId: id,
    user,
    metadata: {
      weekday: schedule.weekday,
      timeSlot: schedule.timeSlot,
      topic: schedule.topic,
      leader: schedule.leader,
    },
    severity: 'warning',
  });
  revalidatePath(`/${siteId}/schedule`);
}
