'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createTrip(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const date = String(formData.get('date') || '');
  const direction = String(formData.get('direction') || 'pickup');
  if (!date) throw new Error('日期為必填');
  const elderId = String(formData.get('elderId') || '') || null;
  const feeStr = String(formData.get('fee') || '');
  const fee = feeStr ? Number(feeStr) : null;

  await prisma.driverTrip.create({
    data: {
      siteId,
      date: new Date(date),
      elderId,
      direction,
      fee,
      notes: String(formData.get('notes') || '') || null,
    },
  });
  revalidatePath(`/${siteId}/driver-report`);
}

export async function deleteTrip(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const t = await prisma.driverTrip.findUnique({ where: { id } });
  if (!t || t.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.driverTrip.delete({ where: { id } });
  revalidatePath(`/${siteId}/driver-report`);
}
