'use server';

import { revalidatePath } from 'next/cache';
import { FinanceType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createFinance(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const type = String(formData.get('type') || 'expense') as FinanceType;
  const category = String(formData.get('category') || '').trim();
  const amount = Number(formData.get('amount') || 0);
  const date = String(formData.get('date') || '');
  if (!category || !amount || !date) throw new Error('必填欄位不可空白');

  await prisma.financeRecord.create({
    data: {
      siteId,
      type,
      category,
      amount,
      date: new Date(date),
      description: String(formData.get('description') || '') || null,
      createdBy: user.name,
    },
  });

  revalidatePath(`/${siteId}/expense`);
  revalidatePath(`/${siteId}/fees`);
}

export async function deleteFinance(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const r = await prisma.financeRecord.findUnique({ where: { id } });
  if (!r || r.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.financeRecord.delete({ where: { id } });
  revalidatePath(`/${siteId}/expense`);
  revalidatePath(`/${siteId}/fees`);
}
