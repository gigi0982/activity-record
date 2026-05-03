'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { LineConfigurationError, LinePushError, sendLineTestMessage } from '@/lib/line';
import { getSiteConfig } from '@/config/sites';
import { redirect } from 'next/navigation';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

export async function createLineBinding(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const elderId = String(formData.get('elderId') || '');
  const lineUserId = String(formData.get('lineUserId') || '').trim();
  if (!elderId || !lineUserId) throw new Error('必填欄位不可空白');
  const elder = await prisma.elder.findUnique({ where: { id: elderId }, select: { siteId: true } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');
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
  const binding = await prisma.lineBinding.findUnique({ where: { id }, select: { siteId: true } });
  if (!binding || binding.siteId !== siteId) throw new Error('LINE 綁定不存在');
  await prisma.lineBinding.update({ where: { id }, data: { isActive: false } });
  revalidatePath(`/${siteId}/line-settings`);
}

export async function testLineBinding(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const binding = await prisma.lineBinding.findUnique({
    where: { id },
    include: { elder: { select: { name: true } } },
  });
  if (!binding || binding.siteId !== siteId || !binding.isActive) {
    throw new Error('LINE 綁定不存在');
  }

  try {
    await sendLineTestMessage({
      lineUserId: binding.lineUserId,
      elderName: binding.elder.name,
      siteName: getSiteConfig(siteId)?.name,
    });
  } catch (error) {
    console.error('LINE test push failed:', error);
    const reason =
      error instanceof LineConfigurationError
        ? 'missing-token'
        : error instanceof LinePushError
          ? 'send-failed'
          : 'unknown';
    redirect(`/${siteId}/line-settings?test=failed&reason=${reason}`);
  }

  redirect(`/${siteId}/line-settings?test=success`);
}

// ── 待確認家屬登記：連結至長者 ─────────────────────────────────────────────
export async function linkPendingRegistration(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const pendingId = String(formData.get('pendingId') || '');
  const elderId = String(formData.get('elderId') || '');
  const lineUserId = String(formData.get('lineUserId') || '').trim();
  if (!pendingId || !elderId || !lineUserId) throw new Error('必填欄位不可空白');

  const elder = await prisma.elder.findUnique({ where: { id: elderId }, select: { siteId: true } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  const displayName = String(formData.get('displayName') || '') || null;
  const relationship = String(formData.get('relationship') || '') || null;

  await prisma.$transaction([
    prisma.lineBinding.create({
      data: {
        siteId,
        elderId,
        lineUserId,
        displayName,
        relationship,
        notifyHealth: true,
        notifyActivity: false,
      },
    }),
    prisma.pendingFamilyRegistration.update({
      where: { id: pendingId },
      data: { isLinked: true },
    }),
  ]);

  revalidatePath(`/${siteId}/line-settings`);
}

// ── 待確認家屬登記：略過（不連結）──────────────────────────────────────────
export async function dismissPendingRegistration(siteId: string, pendingId: string) {
  const user = await requireUser();
  guard(siteId, user);
  await prisma.pendingFamilyRegistration.update({
    where: { id: pendingId },
    data: { isLinked: true },
  });
  revalidatePath(`/${siteId}/line-settings`);
}
