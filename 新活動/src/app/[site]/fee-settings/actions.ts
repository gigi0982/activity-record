'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function updateFeeRates(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const rates = {
    monthlyFee: Number(formData.get('monthlyFee') || 0),
    mealFee: Number(formData.get('mealFee') || 0),
    transportFee: Number(formData.get('transportFee') || 0),
    notes: String(formData.get('notes') || ''),
  };

  await prisma.site.update({
    where: { id: siteId },
    data: { feeRates: rates },
  });

  revalidatePath(`/${siteId}/fee-settings`);
}
