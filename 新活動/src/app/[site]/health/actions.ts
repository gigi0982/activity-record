'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Prisma } from '@prisma/client';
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

function parsePositiveDecimal(v: FormDataEntryValue | null, label: string): number | null {
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 9999.9) {
    throw new Error(`${label}必須是大於 0 的數字`);
  }
  const rounded = Math.round(n * 10) / 10;
  if (rounded <= 0) throw new Error(`${label}必須是大於 0 的數字`);
  return rounded;
}

function parseDateInput(dateText: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) throw new Error('日期格式錯誤');
  const [year, month, day] = dateText.split('-').map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    throw new Error('日期格式錯誤');
  }
  return candidate;
}

function hasMeasurement(values: {
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  temperature: number | null;
  weight: number | null;
  height: number | null;
  notes: string | null;
}) {
  return (
    values.systolic !== null ||
    values.diastolic !== null ||
    values.pulse !== null ||
    values.temperature !== null ||
    values.weight !== null ||
    values.height !== null ||
    !!values.notes
  );
}

export async function createHealthRecord(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const elderId = String(formData.get('elderId') || '');
  const dateText = String(formData.get('date') || '');
  const timeSlot = String(formData.get('time') || '') || null;
  if (!elderId || !dateText) throw new Error('長者與日期為必填');
  if (timeSlot && !['上午', '下午'].includes(timeSlot)) throw new Error('時段格式錯誤');
  const date = parseDateInput(dateText);

  const systolic = parseInt2(formData.get('systolic'));
  const diastolic = parseInt2(formData.get('diastolic'));
  const pulse = parseInt2(formData.get('pulse'));
  const temperature = parseFloat2(formData.get('temperature'));
  const weight = parsePositiveDecimal(formData.get('weight'), '體重');
  const height = parsePositiveDecimal(formData.get('height'), '身高');
  const bpStatus = getBPStatus(systolic, diastolic);
  const tempStatus = getTempStatus(temperature);

  const elder = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  const data = {
    siteId,
    elderId,
    date,
    time: timeSlot,
    systolic,
    diastolic,
    pulse,
    temperature,
    weight,
    height,
    bpStatus,
    tempStatus,
    notes: String(formData.get('notes') || '').trim() || null,
  };

  const existing = await prisma.healthRecord.findMany({
    where: { siteId, elderId, date, time: timeSlot },
    select: { id: true },
    orderBy: { createdAt: 'desc' },
  });

  if (existing[0]) {
    await prisma.healthRecord.update({ where: { id: existing[0].id }, data });
    const duplicateIds = existing.slice(1).map((record) => record.id);
    if (duplicateIds.length > 0) {
      await prisma.healthRecord.deleteMany({ where: { id: { in: duplicateIds } } });
    }
  } else {
    await prisma.healthRecord.create({ data });
  }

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
          date: dateText,
        });
    } catch (err) {
      console.error('LINE notify failed:', err);
    }
  }

  revalidatePath(`/${siteId}/health`);
  const nextElderId = String(formData.get('nextElderId') || elderId);
  const historyElderId = String(formData.get('historyElder') || '').trim();
  const searchParams = new URLSearchParams({
    saved: '1',
    date: dateText,
    slot: timeSlot || '',
    elder: nextElderId,
  });
  if (historyElderId) searchParams.set('historyElder', historyElderId);
  redirect(`/${siteId}/health?${searchParams}`);
}

export async function saveBatchHealthRecords(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const dateText = String(formData.get('date') || '');
  const timeSlot = String(formData.get('timeSlot') || '');
  if (!dateText || !['上午', '下午'].includes(timeSlot)) throw new Error('日期與時段為必填');
  const date = parseDateInput(dateText);

  const elders = await prisma.elder.findMany({
    where: { siteId, isActive: true },
    select: { id: true, name: true },
  });
  const elderMap = new Map(elders.map((elder) => [elder.id, elder]));
  const rows = elders
    .map((elder) => {
      const values = {
        systolic: parseInt2(formData.get(`systolic_${elder.id}`)),
        diastolic: parseInt2(formData.get(`diastolic_${elder.id}`)),
        pulse: parseInt2(formData.get(`pulse_${elder.id}`)),
        temperature: parseFloat2(formData.get(`temperature_${elder.id}`)),
        weight: parsePositiveDecimal(formData.get(`weight_${elder.id}`), '體重'),
        height: parsePositiveDecimal(formData.get(`height_${elder.id}`), '身高'),
        notes: String(formData.get(`notes_${elder.id}`) || '').trim() || null,
      };
      return {
        elderId: elder.id,
        ...values,
        bpStatus: getBPStatus(values.systolic, values.diastolic),
        tempStatus: getTempStatus(values.temperature),
      };
    })
    .filter(hasMeasurement);

  const notifications: {
    elderId: string;
    elderName: string;
    bpStatus: string | null;
    tempStatus: string | null;
    systolic: number | null;
    diastolic: number | null;
    temperature: number | null;
  }[] = [];

  await prisma.$transaction(
    async (tx) => {
      for (const row of rows) {
        const existing = await tx.healthRecord.findMany({
          where: { siteId, elderId: row.elderId, date, time: timeSlot },
          select: { id: true },
          orderBy: { createdAt: 'desc' },
        });
        const data = {
          siteId,
          elderId: row.elderId,
          date,
          time: timeSlot,
          systolic: row.systolic,
          diastolic: row.diastolic,
          pulse: row.pulse,
          temperature: row.temperature,
          weight: row.weight,
          height: row.height,
          bpStatus: row.bpStatus,
          tempStatus: row.tempStatus,
          notes: row.notes,
        };

        if (existing[0]) {
          await tx.healthRecord.update({ where: { id: existing[0].id }, data });
          const duplicateIds = existing.slice(1).map((record) => record.id);
          if (duplicateIds.length > 0) {
            await tx.healthRecord.deleteMany({ where: { id: { in: duplicateIds } } });
          }
        } else {
          await tx.healthRecord.create({ data });
        }

        const isAbnormal =
          (row.bpStatus && row.bpStatus !== '正常') ||
          (row.tempStatus && row.tempStatus !== '正常');
        const elder = elderMap.get(row.elderId);
        if (isAbnormal && elder) {
          notifications.push({
            elderId: row.elderId,
            elderName: elder.name,
            bpStatus: row.bpStatus,
            tempStatus: row.tempStatus,
            systolic: row.systolic,
            diastolic: row.diastolic,
            temperature: row.temperature,
          });
        }
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  await Promise.all(
    notifications.map(async (notification) => {
      try {
        await notifyHealthAbnormal({
          siteId,
          elderId: notification.elderId,
          elderName: notification.elderName,
          bpStatus: notification.bpStatus,
          tempStatus: notification.tempStatus,
          systolic: notification.systolic,
          diastolic: notification.diastolic,
          temperature: notification.temperature,
          date: dateText,
        });
      } catch (err) {
        console.error('LINE notify failed:', err);
      }
    })
  );

  revalidatePath(`/${siteId}/health`);
  redirect(`/${siteId}/health?saved=1&date=${encodeURIComponent(dateText)}&slot=${encodeURIComponent(timeSlot)}`);
}

export async function deleteHealthRecord(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const r = await prisma.healthRecord.findUnique({ where: { id } });
  if (!r || r.siteId !== siteId) throw new Error('NOT_FOUND');
  await prisma.healthRecord.delete({ where: { id } });
  revalidatePath(`/${siteId}/health`);
}
