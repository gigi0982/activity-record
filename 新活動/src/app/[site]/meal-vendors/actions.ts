'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { BILLING_TX, lockSiteBilling } from '@/lib/billing-lock';
import { requireUser } from '@/lib/session';
import { canAccessSite, SessionUser } from '@/lib/auth';
import { isMealVendorKind } from '@/lib/meal-vendors';

const MAX_VENDOR_NAME_LENGTH = 40;

function guard(siteId: string, user: SessionUser) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
  if (!['superAdmin', 'financeAdmin', 'siteAdmin'].includes(user.role)) {
    throw new Error('INSUFFICIENT_PERMISSIONS');
  }
}

function revalidateVendorConsumers(siteId: string) {
  revalidatePath(`/${siteId}/meal-vendors`);
  revalidatePath(`/${siteId}/quick`);
  revalidatePath(`/${siteId}/fees`);
}

export async function createMealVendor(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const kind = String(formData.get('kind') || '');
  if (!isMealVendorKind(kind)) throw new Error('廠商類別格式錯誤');
  const name = String(formData.get('name') || '').trim();
  if (!name) throw new Error('廠商名稱不可空白');
  if (name.length > MAX_VENDOR_NAME_LENGTH) throw new Error(`廠商名稱不可超過 ${MAX_VENDOR_NAME_LENGTH} 字`);

  await prisma.mealVendor.upsert({
    where: { siteId_kind_name: { siteId, kind, name } },
    create: { siteId, kind, name },
    update: { isActive: true },
  });

  revalidateVendorConsumers(siteId);
}

export async function setMealVendorActive(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const id = String(formData.get('id') || '');
  const isActive = String(formData.get('isActive') || '') === 'true';
  if (!id) throw new Error('廠商 ID 不可空白');

  // 和快速登記共用帳務鎖：停用不能插在「確認廠商可選」與寫入餐費之間。
  const result = await prisma.$transaction(async (tx) => {
    await lockSiteBilling(tx, siteId);
    return tx.mealVendor.updateMany({ where: { id, siteId }, data: { isActive } });
  }, BILLING_TX);
  if (result.count === 0) throw new Error('NOT_FOUND');

  revalidateVendorConsumers(siteId);
}
