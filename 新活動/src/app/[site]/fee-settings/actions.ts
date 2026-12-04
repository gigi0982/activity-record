'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { BILLING_TX, lockSiteBilling } from '@/lib/billing-lock';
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

  await prisma.$transaction(async (tx) => {
    // 和週薪確認、車趟異動共用帳務鎖：確認中途改費率，薪資單和支出帳會各用一版。
    await lockSiteBilling(tx, siteId);
    const site = await tx.site.findUniqueOrThrow({ where: { id: siteId }, select: { feeRates: true } });
    // 整張費率一起送出，舊畫面會把別人剛改的單價寫回原樣。
    if (formData.get('base') !== JSON.stringify(site.feeRates)) {
      throw new Error('費率在你開啟畫面後已被更新，這次沒有儲存。請記下要改的數字，重新整理頁面後再填。');
    }
    await tx.site.update({ where: { id: siteId }, data: { feeRates: rates } });
  }, BILLING_TX);

  revalidatePath(`/${siteId}/fee-settings`);
}
