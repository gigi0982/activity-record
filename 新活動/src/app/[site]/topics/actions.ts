'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createTopic(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const name = String(formData.get('name') || '').trim();
  const category = String(formData.get('category') || '').trim() || null;
  if (!name) throw new Error('主題名稱不可空白');
  await prisma.topic.upsert({
    where: { siteId_name: { siteId, name } },
    create: { siteId, name, category },
    update: { category, isActive: true },
  });
  revalidatePath(`/${siteId}/topics`);
}

export async function deleteTopic(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const topic = await prisma.topic.findUnique({ where: { id } });
  if (!topic || topic.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.topic.update({ where: { id }, data: { isActive: false } });
  revalidatePath(`/${siteId}/topics`);
}
