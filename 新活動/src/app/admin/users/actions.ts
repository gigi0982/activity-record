'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { hashPassword } from '@/lib/auth';

async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== 'superAdmin') throw new Error('FORBIDDEN');
  return user;
}

export async function createUser(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get('id') || '').trim();
  const name = String(formData.get('name') || '').trim();
  const password = String(formData.get('password') || '').trim();
  const role = String(formData.get('role') || 'staff') as
    | 'superAdmin'
    | 'financeAdmin'
    | 'siteAdmin'
    | 'staff';
  const siteId = String(formData.get('siteId') || '');
  if (!id || !name || !password || !siteId) throw new Error('必填欄位不可空白');

  await prisma.user.create({
    data: {
      id,
      name,
      passwordHash: await hashPassword(password),
      role,
      siteId,
    },
  });

  revalidatePath('/admin/users');
}

export async function resetPassword(userId: string, formData: FormData) {
  await requireAdmin();
  const password = String(formData.get('password') || '').trim();
  if (!password) throw new Error('密碼不可空白');
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(password) },
  });
  revalidatePath('/admin/users');
}

export async function toggleUserActive(userId: string) {
  await requireAdmin();
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u) throw new Error('NOT_FOUND');
  await prisma.user.update({ where: { id: userId }, data: { isActive: !u.isActive } });
  revalidatePath('/admin/users');
}
