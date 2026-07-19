'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { canAccessSite } from '@/lib/auth';
import { parseElderWorkbook, parseImportPayload, type ElderImportRow } from '@/lib/elder-import';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { initialImportState, type ImportPreviewRow, type ImportState } from './state';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function toDate(value: string | null) {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

function mergeUnique(current: string[], incoming: string[]) {
  return Array.from(new Set([...current, ...incoming].map((item) => item.trim()).filter(Boolean)));
}

function mergeNotes(current: string | null, incoming: string | null) {
  if (!incoming) return current;
  if (!current) return incoming;
  if (current.includes(incoming)) return current;
  return `${current}\n\n匯入補充：\n${incoming}`;
}

async function buildPreview(siteId: string, rows: ElderImportRow[], sheetName?: string): Promise<ImportState> {
  const existing = await prisma.elder.findMany({
    where: { siteId },
    select: { id: true, name: true, birthDate: true, caseNumber: true },
  });
  const byCaseNumber = new Map(existing.filter((elder) => elder.caseNumber).map((elder) => [elder.caseNumber, elder]));
  const byNameAndBirthDate = new Map(
    existing
      .filter((elder) => elder.birthDate)
      .map((elder) => [`${elder.name}:${elder.birthDate?.toISOString().split('T')[0]}`, elder])
  );
  const byName = new Map(existing.map((elder) => [elder.name, elder]));

  const previewRows: ImportPreviewRow[] = rows.map((row) => {
    const birthKey = row.birthDate ? `${row.name}:${row.birthDate}` : null;
    const matchedByCase = row.caseNumber ? byCaseNumber.get(row.caseNumber) : null;
    const matchedByBirth = birthKey ? byNameAndBirthDate.get(birthKey) : null;
    const matchedByName = !row.caseNumber && !row.birthDate ? byName.get(row.name) : null;
    const matched = matchedByCase || matchedByBirth || matchedByName;
    return {
      ...row,
      action: matched ? 'update' : 'create',
      warning:
        !matchedByCase && !matchedByBirth && matchedByName
          ? '只有姓名相同，請確認是否同一位長者'
          : null,
    };
  });

  return {
    status: 'preview',
    message: `已解析 ${previewRows.length} 筆長者資料`,
    sheetName,
    rows: previewRows,
    summary: {
      total: previewRows.length,
      create: previewRows.filter((row) => row.action === 'create').length,
      update: previewRows.filter((row) => row.action === 'update').length,
    },
  };
}

export async function previewElderImport(siteId: string, _prevState: ImportState, formData: FormData): Promise<ImportState> {
  try {
    const user = await requireUser();
    guard(siteId, user);
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) throw new Error('請選擇 Excel 檔案');
    const parsed = await parseElderWorkbook(file, siteId);
    if (parsed.rows.length === 0) throw new Error('找不到可匯入的長者資料');
    return await buildPreview(siteId, parsed.rows, parsed.sheetName);
  } catch (error) {
    return {
      ...initialImportState,
      status: 'error',
      message: error instanceof Error ? error.message : '匯入預覽失敗',
    };
  }
}

export async function commitElderImport(siteId: string, _prevState: ImportState, formData: FormData): Promise<ImportState> {
  try {
    const user = await requireUser();
    guard(siteId, user);
    const rows = parseImportPayload(String(formData.get('payload') || ''));
    const preview = await buildPreview(siteId, rows);

    for (const row of rows) {
      const existing = await prisma.elder.findFirst({
        where: {
          siteId,
          OR: [
            ...(row.caseNumber ? [{ caseNumber: row.caseNumber }] : []),
            ...(row.birthDate ? [{ name: row.name, birthDate: toDate(row.birthDate) }] : []),
            ...(!row.caseNumber && !row.birthDate ? [{ name: row.name }] : []),
          ],
        },
      });

      if (existing) {
        await prisma.elder.update({
          where: { id: existing.id },
          data: {
            caseNumber: row.caseNumber || existing.caseNumber,
            intakeDate: toDate(row.intakeDate) || existing.intakeDate,
            closureDate: toDate(row.closureDate),
            closureReason: row.closureReason || null,
            birthDate: toDate(row.birthDate) || existing.birthDate,
            cmsLevel: row.cmsLevel || existing.cmsLevel,
            cdrLevel: row.cdrLevel || existing.cdrLevel,
            caseSource: row.caseSource || existing.caseSource,
            followUpHospital: row.followUpHospital || existing.followUpHospital,
            dynamicInterests: mergeUnique(existing.dynamicInterests, row.dynamicInterests),
            staticInterests: mergeUnique(existing.staticInterests, row.staticInterests),
            notes: mergeNotes(existing.notes, row.notes),
            isActive: !row.closureDate,
          },
        });
      } else {
        await prisma.elder.create({
          data: {
            siteId,
            name: row.name,
            caseNumber: row.caseNumber,
            intakeDate: toDate(row.intakeDate),
            closureDate: toDate(row.closureDate),
            closureReason: row.closureReason,
            birthDate: toDate(row.birthDate),
            cmsLevel: row.cmsLevel,
            cdrLevel: row.cdrLevel,
            caseSource: row.caseSource,
            followUpHospital: row.followUpHospital,
            dynamicInterests: row.dynamicInterests,
            staticInterests: row.staticInterests,
            notes: row.notes,
            isActive: !row.closureDate,
            emergencyContact: Prisma.JsonNull,
          },
        });
      }
    }

    revalidatePath(`/${siteId}/elders`);
    revalidatePath(`/${siteId}/reports/evaluation-forms`);
    return {
      ...preview,
      status: 'success',
      message: `匯入完成：新增 ${preview.summary.create} 筆、更新 ${preview.summary.update} 筆`,
    };
  } catch (error) {
    return {
      ...initialImportState,
      status: 'error',
      message: error instanceof Error ? error.message : '確認匯入失敗',
    };
  }
}
