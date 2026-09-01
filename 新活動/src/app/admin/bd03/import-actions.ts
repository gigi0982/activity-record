'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { writeAuditLog } from '@/lib/audit-log';
import {
  matchAllocationsToElders,
  parseBd03AllocationJson,
  rocYearMonthToRocLabel,
  summarizeLatestQuotaByElder,
  type Bd03MatchedAllocation,
} from '@/lib/bd03-allocation';
import { initialBd03ImportActionState, type Bd03ImportActionState } from './import-state';

const MAX_JSON_LENGTH = 2_000_000;

async function loadMatches(jsonText: string) {
  if (jsonText.length > MAX_JSON_LENGTH) {
    throw new Error('貼上的內容過大，請分批查詢後再匯入。');
  }

  const parsed = parseBd03AllocationJson(jsonText);
  if (!parsed.ok) throw new Error(parsed.error);

  const elders = await prisma.elder.findMany({
    where: { isActive: true },
    select: { id: true, name: true, caseNumber: true, siteId: true },
  });

  return { ...matchAllocationsToElders(parsed.rows, elders), skipped: parsed.skipped };
}

function toPreviewState(
  jsonText: string,
  matched: Bd03MatchedAllocation[],
  unmatched: Awaited<ReturnType<typeof loadMatches>>['unmatched'],
  skipped: number
): Bd03ImportActionState {
  return {
    status: 'preview',
    message:
      matched.length === 0
        ? '沒有任何資料可以對應到系統中的長者，請確認姓名或個案編號是否一致。'
        : `可匯入 ${matched.length} 筆額度分配紀錄。`,
    jsonText,
    preview: matched.map((row) => ({
      elderName: row.elderName,
      siteId: row.siteId,
      periodLabel: row.periodLabel,
      rocLabel: rocYearMonthToRocLabel(row.yyymm),
      quotaType: row.ptype,
      price: row.price,
      matchedBy: row.matchedBy,
    })),
    unmatched: unmatched.map((row) => ({
      name: row.name,
      periodLabel: row.periodLabel,
      quotaType: row.ptype,
      price: row.price,
      reason: row.reason,
    })),
    skipped,
    importedCount: 0,
    updatedElderCount: 0,
  };
}

export async function previewBd03Import(
  _prevState: Bd03ImportActionState,
  formData: FormData
): Promise<Bd03ImportActionState> {
  const jsonText = String(formData.get('jsonText') || '').trim();
  try {
    const user = await requireUser();
    if (user.role !== 'superAdmin') throw new Error('只有超級管理員可以批次匯入 BD03 額度');

    const { matched, unmatched, skipped } = await loadMatches(jsonText);
    return toPreviewState(jsonText, matched, unmatched, skipped);
  } catch (error) {
    return {
      ...initialBd03ImportActionState,
      status: 'error',
      message: error instanceof Error ? error.message : '解析失敗，請稍後再試',
      jsonText,
    };
  }
}

export async function confirmBd03Import(
  _prevState: Bd03ImportActionState,
  formData: FormData
): Promise<Bd03ImportActionState> {
  const jsonText = String(formData.get('jsonText') || '').trim();
  try {
    const user = await requireUser();
    if (user.role !== 'superAdmin') throw new Error('只有超級管理員可以批次匯入 BD03 額度');

    // 確認階段重新解析並重新比對，不採用前端送回的預覽結果。
    const { matched, unmatched, skipped } = await loadMatches(jsonText);
    if (matched.length === 0) {
      return toPreviewState(jsonText, matched, unmatched, skipped);
    }

    const latestByElder = summarizeLatestQuotaByElder(matched);

    await prisma.$transaction([
      ...matched.map((row) =>
        prisma.elderBd03Allocation.upsert({
          where: {
            elderId_yyymm_quotaType: {
              elderId: row.elderId,
              yyymm: row.yyymm,
              quotaType: row.ptype,
            },
          },
          create: {
            siteId: row.siteId,
            elderId: row.elderId,
            yyymm: row.yyymm,
            quotaType: row.ptype,
            price: row.price,
            caseNo: row.caseNo,
            caseStatus: row.caseStatus,
            importedBy: user.name,
          },
          update: {
            price: row.price,
            caseNo: row.caseNo,
            caseStatus: row.caseStatus,
            importedBy: user.name,
          },
        })
      ),
      ...[...latestByElder.entries()].map(([elderId, summary]) =>
        prisma.elder.update({
          where: { id: elderId },
          data: { bd03Quota: summary.total },
        })
      ),
    ]);

    const affectedSiteIds = [...new Set(matched.map((row) => row.siteId))];
    await writeAuditLog({
      action: 'admin.bd03_allocation.imported',
      siteId: affectedSiteIds.length === 1 ? affectedSiteIds[0] : null,
      targetType: 'elder.bd03_allocation',
      targetId: null,
      user,
      metadata: {
        importedCount: matched.length,
        updatedElderCount: latestByElder.size,
        unmatchedCount: unmatched.length,
        skippedCount: skipped,
        siteIds: affectedSiteIds,
      },
    });

    revalidatePath('/admin/bd03');
    for (const siteId of affectedSiteIds) {
      revalidatePath(`/${siteId}/elders`);
      revalidatePath(`/${siteId}/quick`);
      revalidatePath(`/${siteId}/fees`);
    }

    return {
      status: 'success',
      message: `已匯入 ${matched.length} 筆額度分配，並更新 ${latestByElder.size} 位長者的最新 BD03 額度。`,
      jsonText: '',
      preview: [],
      unmatched: unmatched.map((row) => ({
        name: row.name,
        periodLabel: row.periodLabel,
        quotaType: row.ptype,
        price: row.price,
        reason: row.reason,
      })),
      skipped,
      importedCount: matched.length,
      updatedElderCount: latestByElder.size,
    };
  } catch (error) {
    return {
      ...initialBd03ImportActionState,
      status: 'error',
      message: error instanceof Error ? error.message : '匯入失敗，請稍後再試',
      jsonText,
    };
  }
}
