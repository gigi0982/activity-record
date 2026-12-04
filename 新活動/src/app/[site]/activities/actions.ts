'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';
import { parseActivityPhotos } from '@/lib/activity-photos';
import { activityVersion } from '@/lib/activity-version';
import { BILLING_TX, lockSiteBilling } from '@/lib/billing-lock';
import { QUICK_AUTO_CREATED_BY, QUICK_AUTO_DRIVER_NOTE, quickAttendanceKey } from '@/lib/quick-registration';
import type { Prisma } from '@prisma/client';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

interface ParticipantInput {
  elderId: string;
  focusScore?: number | null;
  interactionScore?: number | null;
  attentionScore?: number | null;
  level?: string | null;
  notes?: string | null;
}

function parseParticipants(formData: FormData): ParticipantInput[] {
  const result: ParticipantInput[] = [];
  const raw = formData.get('participantsJson');
  if (typeof raw === 'string' && raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // ignore
    }
  }
  return result;
}

async function ensureParticipantsBelongToSite(siteId: string, participants: ParticipantInput[]) {
  const elderIds = Array.from(new Set(participants.map((participant) => participant.elderId).filter(Boolean)));
  if (elderIds.length === 0) return;

  const elders = await prisma.elder.findMany({
    where: { siteId, id: { in: elderIds } },
    select: { id: true },
  });
  if (elders.length !== elderIds.length) throw new Error('活動參與長者不屬於目前據點');
}

/** 快速登記建立的活動帶著費用與車趟；在這裡移除出席不會一起更正，要回快速登記取消。 */
async function assertNoQuickBilling(tx: Prisma.TransactionClient, siteId: string, date: Date, elderIds: string[]) {
  if (elderIds.length === 0) return;
  const [records, trips] = await Promise.all([
    tx.financeRecord.findMany({
      where: { siteId, date, createdBy: QUICK_AUTO_CREATED_BY, OR: elderIds.map((id) => ({ description: { contains: `[quick:${id}:` } })) },
      select: { description: true },
    }),
    tx.driverTrip.findMany({
      where: { siteId, date, elderId: { in: elderIds }, notes: { startsWith: QUICK_AUTO_DRIVER_NOTE } },
      select: { elderId: true },
    }),
  ]);
  const billed = elderIds.filter(
    (id) => trips.some((trip) => trip.elderId === id) || records.some((record) => record.description?.includes(`[quick:${id}:`))
  );
  if (billed.length === 0) return;
  const elders = await tx.elder.findMany({ where: { id: { in: billed } }, select: { name: true } });
  throw new Error(
    `${elders.map((elder) => elder.name).join('、')}在這天有快速登記帶入的費用或車趟，請到「快速登記」取消出席，費用與車趟才會一起更正。`
  );
}

export async function createActivity(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const date = String(formData.get('date') || '');
  const topic = String(formData.get('topic') || '').trim();
  if (!date || !topic) throw new Error('日期與主題為必填');

  const purposes = String(formData.get('purposes') || '')
    .split(/[,、]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const photos = parseActivityPhotos(formData.get('photos'));

  const participants = parseParticipants(formData);
  await ensureParticipantsBelongToSite(siteId, participants);

  const activity = await prisma.$transaction(async (tx) => {
    await assertDateNotMonthlyLocked(tx, siteId, new Date(date), 'activities');
    return tx.activity.create({
      data: {
        siteId,
        date: new Date(date),
        time: String(formData.get('time') || '') || null,
        topic,
        activityName: String(formData.get('activityName') || '') || null,
        purposes,
        leader: String(formData.get('leader') || '') || null,
        coLeader: String(formData.get('coLeader') || '') || null,
        recorder: String(formData.get('recorder') || '') || null,
        materials: String(formData.get('materials') || '') || null,
        notes: String(formData.get('notes') || '') || null,
        photos,
        createdBy: user.name,
        participants: {
          create: participants.map((p) => ({
            elderId: p.elderId,
            focusScore: p.focusScore ?? null,
            interactionScore: p.interactionScore ?? null,
            attentionScore: p.attentionScore ?? null,
            level: p.level ?? null,
            notes: p.notes ?? null,
          })),
        },
      },
    });
  }, BILLING_TX);

  revalidatePath(`/${siteId}/activities`);
  redirect(`/${siteId}/activities/${activity.id}`);
}

export async function updateActivity(siteId: string, activityId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.activity.findUnique({ where: { id: activityId } });
  if (!existing || existing.siteId !== siteId) throw new Error('活動不存在');

  const nextDate = new Date(String(formData.get('date') || existing.date.toISOString()));
  const purposes = String(formData.get('purposes') || '')
    .split(/[,、]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const photos = parseActivityPhotos(formData.get('photos'));

  const participants = parseParticipants(formData);
  await ensureParticipantsBelongToSite(siteId, participants);

  const time = String(formData.get('time') || '') || null;
  const version = await prisma.$transaction(async (tx) => {
    await lockSiteBilling(tx, siteId);
    const current = await tx.activity.findUnique({ where: { id: activityId }, include: { participants: true } });
    if (!current) throw new Error('活動不存在（可能已被刪除）');
    await assertDateNotMonthlyLocked(tx, siteId, current.date, 'activities');
    await assertDateNotMonthlyLocked(tx, siteId, nextDate, 'activities');
    if (activityVersion(current) !== String(formData.get('baseVersion') || '')) {
      throw new Error(
        '這筆活動在你開啟畫面後已被更新（可能是其他裝置或快速登記），為避免蓋掉對方的紀錄，這次沒有儲存。請記下要改的內容，按「清除本機草稿」載入最新資料後再修改。'
      );
    }
    if (current.createdBy === QUICK_AUTO_CREATED_BY) {
      const moved = nextDate.getTime() !== current.date.getTime() || time !== current.time;
      const kept = new Set(moved ? [] : participants.map((p) => p.elderId));
      // 增減出席或搬移這筆活動會改到快速登記，要受「快速登錄」月結限制；只改評分不受影響。
      if (moved || quickAttendanceKey(participants) !== quickAttendanceKey(current.participants)) {
        await assertDateNotMonthlyLocked(tx, siteId, current.date, 'quickRegistration');
        await assertDateNotMonthlyLocked(tx, siteId, nextDate, 'quickRegistration');
      }
      await assertNoQuickBilling(tx, siteId, current.date, current.participants.map((p) => p.elderId).filter((id) => !kept.has(id)));
    }

    await tx.activity.update({
      where: { id: activityId },
      data: {
        date: nextDate,
        time,
        topic: String(formData.get('topic') || existing.topic),
        activityName: String(formData.get('activityName') || '') || null,
        purposes,
        leader: String(formData.get('leader') || '') || null,
        coLeader: String(formData.get('coLeader') || '') || null,
        recorder: String(formData.get('recorder') || '') || null,
        materials: String(formData.get('materials') || '') || null,
        notes: String(formData.get('notes') || '') || null,
        photos,
      },
    });
    await tx.activityParticipant.deleteMany({ where: { activityId } });
    await tx.activityParticipant.createMany({
      data: participants.map((p) => ({
        activityId,
        elderId: p.elderId,
        focusScore: p.focusScore ?? null,
        interactionScore: p.interactionScore ?? null,
        attentionScore: p.attentionScore ?? null,
        level: p.level ?? null,
        notes: p.notes ?? null,
      })),
    });
    return activityVersion(await tx.activity.findUniqueOrThrow({ where: { id: activityId }, include: { participants: true } }));
  }, BILLING_TX);

  revalidatePath(`/${siteId}/activities`);
  revalidatePath(`/${siteId}/activities/${activityId}`);
  return { version };
}

export async function deleteActivity(siteId: string, activityId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.activity.findUnique({ where: { id: activityId } });
  if (!existing || existing.siteId !== siteId) throw new Error('活動不存在');

  await prisma.$transaction(async (tx) => {
    await lockSiteBilling(tx, siteId);
    const current = await tx.activity.findUnique({ where: { id: activityId }, include: { participants: true } });
    if (!current) return;
    await assertDateNotMonthlyLocked(tx, siteId, current.date, 'activities');
    if (activityVersion(current) !== String(formData.get('baseVersion') || '')) {
      throw new Error('這筆活動在你開啟畫面後已被更新，為避免連同對方的紀錄一起刪掉，這次沒有刪除。請重新整理頁面確認內容後再刪除。');
    }
    if (current.createdBy === QUICK_AUTO_CREATED_BY) {
      if (current.participants.length > 0) await assertDateNotMonthlyLocked(tx, siteId, current.date, 'quickRegistration');
      await assertNoQuickBilling(tx, siteId, current.date, current.participants.map((p) => p.elderId));
    }
    await tx.activity.delete({ where: { id: activityId } });
  }, BILLING_TX);

  revalidatePath(`/${siteId}/activities`);
  redirect(`/${siteId}/activities`);
}
