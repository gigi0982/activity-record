'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createLineBinding(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const elderId = String(formData.get('elderId') || '');
  const lineUserId = String(formData.get('lineUserId') || '').trim();
  if (!elderId || !lineUserId) throw new Error('必填欄位不可空白');
  await prisma.lineBinding.create({
    data: {
      siteId,
      elderId,
      lineUserId,
      relationship: String(formData.get('relationship') || '') || null,
      displayName: String(formData.get('displayName') || '') || null,
      notifyHealth: formData.get('notifyHealth') === 'on',
      notifyActivity: formData.get('notifyActivity') === 'on',
    },
  });
  revalidatePath(`/${siteId}/line-settings`);
}

export async function deleteLineBinding(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  await prisma.lineBinding.update({ where: { id }, data: { isActive: false } });
  revalidatePath(`/${siteId}/line-settings`);
}
