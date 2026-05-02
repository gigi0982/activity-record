'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite, SessionUser } from '@/lib/auth';

function guard(siteId: string, user: SessionUser) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
  if (!['superAdmin', 'financeAdmin', 'siteAdmin'].includes(user.role)) {
    throw new Error('INSUFFICIENT_PERMISSIONS');
  }
}

export async function updateFeeRates(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const rates = {
    monthlyFee: Number(formData.get('monthlyFee') || 0),
    mealFee: Number(formData.get('mealFee') || 0),
    transportFee: Number(formData.get('transportFee') || 0),
    foreignTransportFee: Number(formData.get('foreignTransportFee') || 0),
    caregiverTransportFee: Number(formData.get('caregiverTransportFee') || 0),
    caregiverMealFee: Number(formData.get('caregiverMealFee') || 0),
    caregiverDriverFee: Number(formData.get('caregiverDriverFee') || 0),
    selfFundedFee: Number(formData.get('selfFundedFee') || 0),
    driverFee: Number(formData.get('driverFee') || 0),
    driverMinDaily: Number(formData.get('driverMinDaily') || 0),
    notes: String(formData.get('notes') || ''),
  };

  await prisma.site.update({
    where: { id: siteId },
    data: { feeRates: rates },
  });

  revalidatePath(`/${siteId}/fee-settings`);
}
