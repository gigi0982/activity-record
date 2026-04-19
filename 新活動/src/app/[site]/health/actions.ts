'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { getBPStatus, getTempStatus } from '@/lib/utils';
import { notifyHealthAbnormal } from '@/lib/line';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function parseInt2(v: FormDataEntryValue | null): number | null {
  if (!v) return null;
  const n = Number(v);
  return isNaN(n) ? null : Math.round(n);
}

function parseFloat2(v: FormDataEntryValue | null): number | null {
  if (!v) return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

export async function createHealthRecord(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const elderId = String(formData.get('elderId') || '');
  const date = String(formData.get('date') || '');
  if (!elderId || !date) throw new Error('長者與日期為必填');

  const systolic = parseInt2(formData.get('systolic'));
  const diastolic = parseInt2(formData.get('diastolic'));
  const pulse = parseInt2(formData.get('pulse'));
  const temperature = parseFloat2(formData.get('temperature'));
  const weight = parseFloat2(formData.get('weight'));
  const bpStatus = getBPStatus(systolic, diastolic);
  const tempStatus = getTempStatus(temperature);

  const elder = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  const record = await prisma.healthRecord.create({
    data: {
      siteId,
      elderId,
      date: new Date(date),
      time: String(formData.get('time') || '') || null,
      systolic,
      diastolic,
      pulse,
      temperature,
      weight,
      bpStatus,
      tempStatus,
      notes: String(formData.get('notes') || '') || null,
    },
  });

  // 異常時推播家屬
  const isAbnormal =
    (bpStatus && bpStatus !== '正常') || (tempStatus && tempStatus !== '正常');
  if (isAbnormal) {
    try {
      await notifyHealthAbnormal({
        siteId,
        elderId,
        elderName: elder.name,
        bpStatus,
        tempStatus,
        systolic,
        diastolic,
        temperature,
        date,
      });
    } catch (err) {
      console.error('LINE notify failed:', err);
    }
  }

  revalidatePath(`/${siteId}/health`);
  return record.id;
}

export async function deleteHealthRecord(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const r = await prisma.healthRecord.findUnique({ where: { id } });
  if (!r || r.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.healthRecord.delete({ where: { id } });
  revalidatePath(`/${siteId}/health`);
}
