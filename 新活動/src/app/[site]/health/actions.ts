'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import { getBPStatus, getTempStatus } from '@/lib/utils';
import { notifyHealthAbnormal } from '@/lib/line';
import {
  HEALTH_FIELD_LABELS,
  hasHealthMeasurement,
  mergeDuplicateHealthValues,
  mergeHealthValues,
  toHealthValues,
  type HealthValues,
} from '@/lib/health-metrics';
import { buildAuditLogData } from '@/lib/audit-log';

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

/**
 * 寫入同一長者、日期、時段的量測：有紀錄就更新、沒有才新增。
 * - 先取交易鎖：兩人同時首次登記時，後到的要等前一筆寫完再看，不會各建一列。
 * - 更新「頁面顯示的那一列」（最新一筆有量測值的），與健康頁讀取的規則一致。
 * - 只套用這次真的改過的欄位（base 是開啟畫面時的值）；別人同時改了同一欄就拒絕。
 * - 既有的重複列：畫面沒帶出的量測併入保留列後才刪（先寫進稽核紀錄）；數值不同的列保留在病歷。
 * 回傳實際寫入的量測值。
 */
async function saveHealthRecordRow(
  tx: Prisma.TransactionClient,
  key: { siteId: string; elderId: string; date: Date; time: string | null },
  base: HealthValues,
  submitted: HealthValues,
  elderName: string,
  user: Awaited<ReturnType<typeof requireUser>>
) {
  const { siteId, elderId, date, time: slot } = key;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`health:${siteId}:${elderId}:${date.toISOString().slice(0, 10)}:${slot ?? ''}`}))`;

  const existing = await tx.healthRecord.findMany({
    where: { siteId, elderId, date, time: slot },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const target = existing.find(hasHealthMeasurement) ?? existing[0];
  if (!target && hasHealthMeasurement(base)) {
    throw new Error(`${elderName}這個時段的紀錄在你開啟畫面後已被刪除，這次沒有儲存。請重新整理頁面確認後再填。`);
  }
  const { values, conflicts } = target
    ? mergeHealthValues(base, submitted, toHealthValues(target))
    : { values: submitted, conflicts: [] };
  if (conflicts.length > 0) {
    throw new Error(
      `${elderName}的${conflicts.join('、')}在你開啟畫面後已被其他人更新，為避免蓋掉對方的數值，這次沒有儲存。請記下要改的內容，重新整理頁面後再填。`
    );
  }
  const others = existing.filter((record) => record.id !== target?.id);
  const { values: kept, covered } = target
    ? mergeDuplicateHealthValues(toHealthValues(target), values, others.map(toHealthValues))
    : { values, covered: [] as boolean[] };
  const data = {
    ...key,
    ...kept,
    bpStatus: getBPStatus(kept.systolic, kept.diastolic),
    tempStatus: getTempStatus(kept.temperature),
  };
  if (!target) {
    await tx.healthRecord.create({ data });
    return data;
  }

  await tx.healthRecord.update({ where: { id: target.id }, data });
  const duplicates = others.filter((_, index) => covered[index]);
  if (duplicates.length === 0) return data;

  const num = (value: { toString(): string } | null) => (value === null ? null : Number(value.toString()));
  const audit = buildAuditLogData({
    action: 'health.duplicate_merged',
    siteId,
    user,
    targetType: 'health_record',
    targetId: target.id,
    severity: 'warning',
    metadata: {
      elderId,
      date: date.toISOString().slice(0, 10),
      slot,
      keptId: target.id,
      removed: duplicates.map((record) => ({
        id: record.id,
        createdAt: record.createdAt,
        systolic: record.systolic,
        diastolic: record.diastolic,
        pulse: record.pulse,
        temperature: num(record.temperature),
        weight: num(record.weight),
        height: num(record.height),
        notes: record.notes,
      })),
    },
  });
  await tx.auditLog.create({ data: { ...audit, metadata: audit.metadata as Prisma.InputJsonValue } });
  await tx.healthRecord.deleteMany({ where: { id: { in: duplicates.map((record) => record.id) } } });
  return data;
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

  const submitted: HealthValues = {
    systolic: parseInt2(formData.get('systolic')),
    diastolic: parseInt2(formData.get('diastolic')),
    pulse: parseInt2(formData.get('pulse')),
    temperature: parseFloat2(formData.get('temperature')),
    weight: parsePositiveDecimal(formData.get('weight'), '體重'),
    height: parsePositiveDecimal(formData.get('height'), '身高'),
    notes: toHealthValues({ notes: formData.get('notes') }).notes,
  };
  const base = toHealthValues(
    Object.fromEntries(Object.keys(HEALTH_FIELD_LABELS).map((field) => [field, formData.get(`base_${field}`)]))
  );

  const elder = await prisma.elder.findUnique({ where: { id: elderId } });
  if (!elder || elder.siteId !== siteId) throw new Error('長者不存在');

  // 空白送出不寫入，也不覆蓋既有量測值。
  if (!hasHealthMeasurement(submitted)) {
    const params = new URLSearchParams({ empty: '1', date: dateText, slot: timeSlot || '', elder: elderId });
    redirect(`/${siteId}/health?${params}`);
  }

  const saved = await prisma.$transaction((tx) =>
    saveHealthRecordRow(tx, { siteId, elderId, date, time: timeSlot }, base, submitted, elder.name, user)
  );

  // 異常時推播家屬
  const { bpStatus, tempStatus, systolic, diastolic, temperature } = saved;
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

/** seen 是畫面上那一列的內容；同事在這之後補登了量測就不刪。 */
export async function deleteHealthRecord(siteId: string, id: string, seen: string) {
  const user = await requireUser();
  guard(siteId, user);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM health_records WHERE id = ${id}::uuid FOR UPDATE`;
    const r = await tx.healthRecord.findUnique({ where: { id } });
    if (!r || r.siteId !== siteId) throw new Error('這筆健康紀錄已不存在，請重新整理頁面。');
    if (JSON.stringify(toHealthValues(r)) !== seen) {
      throw new Error('這筆健康紀錄在你開啟畫面後已被更新，這次沒有刪除。請重新整理頁面，看過新內容再決定。');
    }
    await tx.healthRecord.delete({ where: { id } });
  });
  revalidatePath(`/${siteId}/health`);
}
