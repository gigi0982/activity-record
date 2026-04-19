'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createElder(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const name = String(formData.get('name') || '').trim();
  if (!name) throw new Error('姓名為必填');

  const gender = String(formData.get('gender') || '') || null;
  const birthDateStr = String(formData.get('birthDate') || '');
  const cdrLevel = String(formData.get('cdrLevel') || '') || null;
  const isSelfFunded = formData.get('isSelfFunded') === 'on';
  const isForeign = formData.get('isForeign') === 'on';
  const notes = String(formData.get('notes') || '') || null;
  const emergencyName = String(formData.get('emergencyName') || '') || null;
  const emergencyPhone = String(formData.get('emergencyPhone') || '') || null;
  const emergencyRelation = String(formData.get('emergencyRelation') || '') || null;

  await prisma.elder.create({
    data: {
      siteId,
      name,
      gender,
      birthDate: birthDateStr ? new Date(birthDateStr) : null,
      cdrLevel,
      isSelfFunded,
      isForeign,
      notes,
      emergencyContact:
        emergencyName || emergencyPhone
          ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
          : Prisma.JsonNull,
    },
  });

  revalidatePath(`/${siteId}/elders`);
}

export async function updateElder(siteId: string, elderId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  const name = String(formData.get('name') || '').trim();
  if (!name) throw new Error('姓名為必填');

  const birthDateStr = String(formData.get('birthDate') || '');
  const emergencyName = String(formData.get('emergencyName') || '') || null;
  const emergencyPhone = String(formData.get('emergencyPhone') || '') || null;
  const emergencyRelation = String(formData.get('emergencyRelation') || '') || null;

  await prisma.elder.update({
    where: { id: elderId },
    data: {
      name,
      gender: String(formData.get('gender') || '') || null,
      birthDate: birthDateStr ? new Date(birthDateStr) : null,
      cdrLevel: String(formData.get('cdrLevel') || '') || null,
      isSelfFunded: formData.get('isSelfFunded') === 'on',
      isForeign: formData.get('isForeign') === 'on',
      isActive: formData.get('isActive') === 'on',
      notes: String(formData.get('notes') || '') || null,
      emergencyContact:
        emergencyName || emergencyPhone
          ? { name: emergencyName, phone: emergencyPhone, relation: emergencyRelation }
          : Prisma.JsonNull,
    },
  });

  revalidatePath(`/${siteId}/elders`);
  revalidatePath(`/${siteId}/elders/${elderId}`);
}

export async function deleteElder(siteId: string, elderId: string) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!existing || existing.siteId !== siteId) throw new Error('長者不存在');

  // 軟刪除：改為 isActive = false
  await prisma.elder.update({ where: { id: elderId }, data: { isActive: false } });

  revalidatePath(`/${siteId}/elders`);
}
