'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';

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

  const photos = String(formData.get('photos') || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  await assertDateNotMonthlyLocked(siteId, new Date(date), 'activities');

  const participants = parseParticipants(formData);
  await ensureParticipantsBelongToSite(siteId, participants);

  const activity = await prisma.activity.create({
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

  revalidatePath(`/${siteId}/activities`);
  redirect(`/${siteId}/activities/${activity.id}`);
}

export async function updateActivity(siteId: string, activityId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.activity.findUnique({ where: { id: activityId } });
  if (!existing || existing.siteId !== siteId) throw new Error('活動不存在');

  const nextDate = new Date(String(formData.get('date') || existing.date.toISOString()));
  await assertDateNotMonthlyLocked(siteId, existing.date, 'activities');
  await assertDateNotMonthlyLocked(siteId, nextDate, 'activities');

  const purposes = String(formData.get('purposes') || '')
    .split(/[,、]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const photos = String(formData.get('photos') || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  const participants = parseParticipants(formData);
  await ensureParticipantsBelongToSite(siteId, participants);

  await prisma.$transaction([
    prisma.activity.update({
      where: { id: activityId },
      data: {
        date: nextDate,
        time: String(formData.get('time') || '') || null,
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
    }),
    prisma.activityParticipant.deleteMany({ where: { activityId } }),
    prisma.activityParticipant.createMany({
      data: participants.map((p) => ({
        activityId,
        elderId: p.elderId,
        focusScore: p.focusScore ?? null,
        interactionScore: p.interactionScore ?? null,
        attentionScore: p.attentionScore ?? null,
        level: p.level ?? null,
        notes: p.notes ?? null,
      })),
    }),
  ]);

  revalidatePath(`/${siteId}/activities`);
  revalidatePath(`/${siteId}/activities/${activityId}`);
}

export async function deleteActivity(siteId: string, activityId: string) {
  const user = await requireUser();
  guard(siteId, user);

  const existing = await prisma.activity.findUnique({ where: { id: activityId } });
  if (!existing || existing.siteId !== siteId) throw new Error('活動不存在');

  await assertDateNotMonthlyLocked(siteId, existing.date, 'activities');

  await prisma.activity.delete({ where: { id: activityId } });

  revalidatePath(`/${siteId}/activities`);
  redirect(`/${siteId}/activities`);
}
