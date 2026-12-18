'use server';

import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { canAccessSite } from '@/lib/auth';
import { lockSiteBilling } from '@/lib/billing-lock';
import { lockElderRegistry } from '@/lib/elder-case-number';
import { applyElderImport, parseElderWorkbook, parseImportPayload, reviewElderImport, type ElderImportRow } from '@/lib/elder-import';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { initialImportState, type ImportPreviewRow, type ImportState } from './state';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

const ELDER_IMPORT_SELECT = {
  id: true,
  name: true,
  birthDate: true,
  caseNumber: true,
  intakeDate: true,
  cmsLevel: true,
  cdrLevel: true,
  caseSource: true,
  followUpHospital: true,
  dynamicInterests: true,
  staticInterests: true,
  notes: true,
  isActive: true,
  closureDate: true,
  serviceHistory: true,
  closureReason: true,
  closureNotes: true,
} satisfies Prisma.ElderSelect;

function loadSiteElders(siteId: string, db: Prisma.TransactionClient = prisma) {
  return db.elder.findMany({ where: { siteId }, select: ELDER_IMPORT_SELECT });
}

/**
 * 匯入彼此排隊，並鎖住據點全部長者後才讀。列鎖只涵蓋查詢當下已存在的列，
 * 兩次查詢之間才建立的長者要補鎖後重讀，否則別人可在寫入前結案。
 */
async function loadLockedSiteElders(siteId: string, tx: Prisma.TransactionClient) {
  // 先排據點帳務鎖：BD03 匯入新增分配列時也會鎖長者列，兩邊不排隊會互卡成 deadlock。
  await lockSiteBilling(tx, siteId);
  await lockElderRegistry(tx, siteId);
  for (;;) {
    const locked = await tx.$queryRaw<unknown[]>`SELECT id FROM elders WHERE site_id = ${siteId} FOR UPDATE`;
    const elders = await loadSiteElders(siteId, tx);
    if (elders.length === locked.length) return elders;
  }
}

function buildPreview(
  rows: ElderImportRow[],
  existing: Awaited<ReturnType<typeof loadSiteElders>>,
  sheetName?: string
): ImportState {
  const review = reviewElderImport(rows, existing);
  const previewRows: ImportPreviewRow[] = rows.map((row, index) => {
    const { resolution, reopen } = review[index];
    const warning =
      resolution.kind === 'invalid'
        ? row.rowError
        : resolution.kind === 'ambiguous'
          ? `${resolution.reason ?? '無法唯一辨識長者（同名，或個案編號與姓名指向不同人）'}，本列不會寫入；請核對清冊的姓名、個案編號與出生日期`
          : resolution.kind === 'update' && resolution.matchedBy === 'name'
            ? '只有姓名相同，請確認是否同一位長者'
            : null;
    return {
      ...row,
      action: resolution.kind === 'create' || resolution.kind === 'update' ? resolution.kind : 'skip',
      warning: [warning, reopen].filter(Boolean).join('；') || null,
      reopen,
    };
  });
  const summary = {
    total: previewRows.length,
    create: previewRows.filter((row) => row.action === 'create').length,
    update: previewRows.filter((row) => row.action === 'update').length,
    skip: previewRows.filter((row) => row.action === 'skip').length,
  };

  return {
    status: 'preview',
    message: summary.skip
      ? `已解析 ${summary.total} 筆長者資料；${summary.skip} 筆不會寫入，原因見狀態欄`
      : `已解析 ${summary.total} 筆長者資料`,
    sheetName,
    rows: previewRows,
    summary,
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
    return buildPreview(parsed.rows, await loadSiteElders(siteId), parsed.sheetName);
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
    const seen: unknown = JSON.parse(String(formData.get('seenReopen') || '[]'));
    // 核對返案狀態和寫入要在同一個交易，中間才插不進別人的結案；任何一列失敗整批不寫入。
    const { preview, skipped } = await prisma.$transaction(
      async (tx) => {
        const elders = await loadLockedSiteElders(siteId, tx);
        const preview = buildPreview(rows, elders);
        // 預覽之後才結案或停用的長者，工作人員還沒看過返案提醒：整批不寫入，回傳最新預覽重新確認。
        if (preview.rows.some((row, index) => row.reopen && row.reopen !== (Array.isArray(seen) ? seen[index] : null))) {
          return { preview, skipped: null };
        }
        const skipped = await applyElderImport(rows, elders, {
          create: (name, data) =>
            tx.elder.create({ data: { ...data, siteId, name, emergencyContact: Prisma.JsonNull }, select: ELDER_IMPORT_SELECT }),
          update: (id, data) => tx.elder.update({ where: { id }, data, select: ELDER_IMPORT_SELECT }),
        });
        return { preview, skipped };
      },
      { maxWait: 10_000, timeout: 60_000 }
    );
    if (!skipped) {
      return {
        ...preview,
        status: 'error',
        message: '預覽之後有長者的結案或停用狀態改變了，本次沒有寫入任何資料。請核對下方最新的返案提醒，再按一次「確認匯入」。',
      };
    }

    revalidatePath(`/${siteId}/elders`);
    revalidatePath(`/${siteId}/reports/evaluation-forms`);
    return {
      ...preview,
      status: 'success',
      message: `匯入完成：新增 ${preview.summary.create} 筆、更新 ${preview.summary.update} 筆${
        skipped.length
          ? `；略過 ${skipped.length} 筆（${skipped.map(({ row, reason }) => `${row.name}：${reason}`).join('；')}）。請修正清冊，同名者補個案編號或生日後重匯`
          : ''
      }`,
    };
  } catch (error) {
    return {
      ...initialImportState,
      status: 'error',
      message: error instanceof Error ? error.message : '確認匯入失敗',
    };
  }
}
