'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createMeeting(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const date = String(formData.get('date') || '');
  const title = String(formData.get('title') || '').trim();
  if (!date || !title) throw new Error('日期與主題為必填');
  const attendees = String(formData.get('attendees') || '')
    .split(/[,、\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

  await prisma.meeting.create({
    data: {
      siteId,
      date: new Date(date),
      title,
      content: String(formData.get('content') || '') || null,
      attendees,
      createdBy: user.name,
    },
  });
  revalidatePath(`/${siteId}/meetings`);
}

export async function deleteMeeting(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const m = await prisma.meeting.findUnique({ where: { id } });
  if (!m || m.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.meeting.delete({ where: { id } });
  await writeAuditLog({
    action: 'meeting.delete',
    siteId,
    targetType: 'meeting',
    targetId: id,
    user,
    metadata: {
      title: m.title,
      date: m.date,
      attendeesCount: m.attendees.length,
    },
    severity: 'warning',
  });
  revalidatePath(`/${siteId}/meetings`);
}
