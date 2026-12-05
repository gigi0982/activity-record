'use server';

import { revalidatePath } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { LineConfigurationError, LinePushError, sendLineTestMessage } from '@/lib/line';
import { generateLineBindingCode, lockLineBinding } from '@/lib/line-binding-code';
import { canHandlePendingRegistration } from '@/lib/line-pending';
import { getSiteConfig } from '@/config/sites';
import { redirect } from 'next/navigation';

const MAX_BINDING_CODE_ATTEMPTS = 5;

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

/** 同一長者與 LINE 帳號只留一列：重複建立會讓家屬每則通知收到兩次。 */
async function saveBinding(
  db: Prisma.TransactionClient,
  data: Prisma.LineBindingUncheckedCreateInput,
  { keepActive = false } = {}
) {
  const { elderId, lineUserId } = data;
  await lockLineBinding(db, lineUserId);
  const existing = await db.lineBinding.findFirst({ where: { elderId, lineUserId }, orderBy: { isActive: 'desc' } });
  if (!existing) {
    await db.lineBinding.create({ data });
    return;
  }
  // 申請頁沒有通知開關，受理既有的啟用中綁定時不能把設定改回預設值。
  if (keepActive && existing.isActive) return;
  await db.lineBinding.update({
    where: { id: existing.id },
    // 留白的關係與姓名不蓋掉原本填過的。
    data: { ...data, relationship: data.relationship ?? undefined, displayName: data.displayName ?? undefined, isActive: true },
  });
}

/** 申請沒有據點欄位，受理與略過前要確認這個帳號看得到它。 */
async function assertCanHandlePending(
  db: Prisma.TransactionClient,
  siteId: string,
  user: Awaited<ReturnType<typeof requireUser>>,
  hint: string | null
) {
  const elders = await db.elder.findMany({ where: { siteId, isActive: true }, select: { name: true } });
  if (!canHandlePendingRegistration(user.role, hint, elders.map((elder) => elder.name))) {
    throw new Error('這筆申請的長輩姓名對不上本據點，請由總管理員受理。');
  }
}

export async function createLineBinding(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);
  const elderId = String(formData.get('elderId') || '');
  const lineUserId = String(formData.get('lineUserId') || '').trim();
  if (!elderId || !lineUserId) throw new Error('必填欄位不可空白');
  const elder = await prisma.elder.findUnique({ where: { id: elderId }, select: { siteId: true } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');
  await prisma.$transaction((tx) =>
    saveBinding(tx, {
      siteId,
      elderId,
      lineUserId,
      relationship: String(formData.get('relationship') || '') || null,
      displayName: String(formData.get('displayName') || '') || null,
      notifyHealth: formData.get('notifyHealth') === 'on',
      notifyActivity: formData.get('notifyActivity') === 'on',
    })
  );
  revalidatePath(`/${siteId}/line-settings`);
}

export async function deleteLineBinding(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const binding = await prisma.lineBinding.findUnique({ where: { id }, select: { siteId: true, elderId: true, lineUserId: true } });
  if (!binding || binding.siteId !== siteId) throw new Error('LINE 綁定不存在');
  const { elderId, lineUserId } = binding;
  // 舊資料可能同一長者與帳號有多列啟用中綁定：只停選到的那列，健康通知照樣送出去。
  await prisma.$transaction(async (tx) => {
    await lockLineBinding(tx, lineUserId);
    await tx.lineBinding.updateMany({ where: { elderId, lineUserId }, data: { isActive: false } });
  });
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
/** 開頁時看到的申請：家屬重新送出會換收件時間，舊畫面就對不上。 */
type SeenRegistration = { elderNameHint: string | null; receivedAt: Date };

export async function linkPendingRegistration(siteId: string, formData: FormData, seen: SeenRegistration) {
  const user = await requireUser();
  guard(siteId, user);

  const pendingId = String(formData.get('pendingId') || '');
  const elderId = String(formData.get('elderId') || '');
  if (!pendingId || !elderId) throw new Error('必填欄位不可空白');

  const elder = await prisma.elder.findUnique({ where: { id: elderId }, select: { siteId: true } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  const displayName = String(formData.get('displayName') || '') || null;
  const relationship = String(formData.get('relationship') || '') || null;

  await prisma.$transaction(async (tx) => {
    // 先以「仍待處理、內容沒變」搶下申請：舊畫面再受理一次，會把通知綁到第二位長者。
    const claimed = await tx.pendingFamilyRegistration.updateMany({
      where: { id: pendingId, isLinked: false, elderNameHint: seen.elderNameHint, receivedAt: seen.receivedAt },
      data: { isLinked: true },
    });
    if (claimed.count === 0) {
      throw new Error('這筆申請已被處理，或家屬剛更新了長輩姓名。請重新整理頁面後確認。');
    }
    const { lineUserId, elderNameHint } = await tx.pendingFamilyRegistration.findUniqueOrThrow({ where: { id: pendingId } });
    await assertCanHandlePending(tx, siteId, user, elderNameHint);
    await saveBinding(
      tx,
      { siteId, elderId, lineUserId, displayName, relationship, notifyHealth: true, notifyActivity: false },
      { keepActive: true }
    );
  });

  revalidatePath(`/${siteId}/line-settings`);
}

// ── 待確認家屬登記：略過（不連結）──────────────────────────────────────────
export async function dismissPendingRegistration(siteId: string, pendingId: string, seen: SeenRegistration) {
  const user = await requireUser();
  guard(siteId, user);
  const pending = await prisma.pendingFamilyRegistration.findUnique({ where: { id: pendingId } });
  if (!pending) return;
  await assertCanHandlePending(prisma, siteId, user, pending.elderNameHint);
  // 舊畫面不能略過家屬剛重新送出的申請。
  await prisma.pendingFamilyRegistration.updateMany({
    where: { id: pendingId, isLinked: false, elderNameHint: seen.elderNameHint, receivedAt: seen.receivedAt },
    data: { isLinked: true },
  });
  revalidatePath(`/${siteId}/line-settings`);
}

// ── 產生／重新產生長者綁定碼：家屬在 LINE 官方帳號輸入此碼即可自動綁定 ──────
export async function regenerateElderBindingCode(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const elderId = String(formData.get('elderId') || '');
  if (!elderId) throw new Error('長者不可空白');
  const elder = await prisma.elder.findUnique({ where: { id: elderId }, select: { siteId: true } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  for (let attempt = 0; attempt < MAX_BINDING_CODE_ATTEMPTS; attempt++) {
    try {
      await prisma.elder.update({
        where: { id: elderId },
        data: { lineBindingCode: generateLineBindingCode() },
      });
      revalidatePath(`/${siteId}/line-settings`);
      return;
    } catch (error) {
      const isUniqueConflict =
        error instanceof Error && 'code' in error && (error as { code?: string }).code === 'P2002';
      if (!isUniqueConflict) throw error;
    }
  }
  throw new Error('產生綁定碼失敗，請再試一次');
}
