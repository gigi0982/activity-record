'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { writeAuditLog } from '@/lib/audit-log';
import { lockSiteBilling } from '@/lib/billing-lock';
import { recalcChangedTransportCharges, snapshotTransportQuotas } from '@/lib/transport-recalc';
import {
  BD03_BASELINE_TYPE,
  BD03_BASELINE_YYYMM,
  bd03BaselinePrice,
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

  // 已結案者要一起比對案號，否則補匯他們的額度會落到同名的在案長者；已刪除者不列入。
  const elders = await prisma.elder.findMany({
    where: { OR: [{ isActive: true }, { closureDate: { not: null } }] },
    select: { id: true, name: true, caseNumber: true, siteId: true, isActive: true },
  });
  const candidates = elders.map(({ isActive, ...elder }) => ({ ...elder, isClosed: !isActive }));

  return { ...matchAllocationsToElders(parsed.rows, candidates), skipped: parsed.skipped };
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
      isClosed: row.isClosed,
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

    const elderIds = [...new Set(matched.map((row) => row.elderId))];
    const fromByElder = new Map<string, number>();
    for (const row of matched) fromByElder.set(row.elderId, Math.min(row.yyymm, fromByElder.get(row.elderId) ?? row.yyymm));

    const recalc = await prisma.$transaction(
      async (tx) => {
        for (const siteId of [...new Set(matched.map((row) => row.siteId))].sort()) await lockSiteBilling(tx, siteId);
        // 下面兩個查詢要在鎖內：同時匯入的另一份檔案寫完後才讀得到它的月份。
        // 還沒有任何分配紀錄的長者：覆寫主檔前先保存原額度，較早的月份才不會改用新額度。
        const firstImport = await tx.elder.findMany({
          where: { id: { in: elderIds }, bd03Allocations: { none: {} } },
          select: { id: true, siteId: true, bd03Quota: true },
        });
        // 主檔額度取「資料庫既有＋本次匯入」中最新的月份，補匯舊月份不會蓋掉較新的額度。
        const stored = await tx.elderBd03Allocation.findMany({
          where: { elderId: { in: elderIds } },
          select: { elderId: true, yyymm: true, quotaType: true, price: true },
        });
        const merged = new Map(
          [...stored.map((row) => ({ ...row, price: Number(row.price) })), ...matched.map((row) => ({ ...row, quotaType: row.ptype }))]
            .map((row) => [`${row.elderId}:${row.yyymm}:${row.quotaType}`, row])
        );
        const latestByElder = summarizeLatestQuotaByElder([...merged.values()]);
        const quotasBefore = await snapshotTransportQuotas(tx, fromByElder);

        for (const elder of firstImport) {
          await tx.elderBd03Allocation.upsert({
            where: {
              elderId_yyymm_quotaType: { elderId: elder.id, yyymm: BD03_BASELINE_YYYMM, quotaType: BD03_BASELINE_TYPE },
            },
            create: {
              siteId: elder.siteId,
              elderId: elder.id,
              yyymm: BD03_BASELINE_YYYMM,
              quotaType: BD03_BASELINE_TYPE,
              price: bd03BaselinePrice(elder.bd03Quota),
              importedBy: user.name,
            },
            update: {},
          });
        }
        for (const row of matched) {
          await tx.elderBd03Allocation.upsert({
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
          });
        }
        for (const [elderId, summary] of latestByElder) {
          await tx.elder.update({ where: { id: elderId }, data: { bd03Quota: summary.total } });
        }

        // 額度變了，已經登記的交通自付額要跟著重算，帳上才不會沿用舊額度。
        return { ...(await recalcChangedTransportCharges(tx, quotasBefore)), updatedElderCount: latestByElder.size };
      },
      { maxWait: 10_000, timeout: 120_000 }
    );

    const affectedSiteIds = [...new Set(matched.map((row) => row.siteId))];
    await writeAuditLog({
      action: 'admin.bd03_allocation.imported',
      siteId: affectedSiteIds.length === 1 ? affectedSiteIds[0] : null,
      targetType: 'elder.bd03_allocation',
      targetId: null,
      user,
      metadata: {
        importedCount: matched.length,
        updatedElderCount: recalc.updatedElderCount,
        unmatchedCount: unmatched.length,
        skippedCount: skipped,
        recalculatedChargeCount: recalc.updated,
        lockedMonthsNotRecalculated: recalc.lockedMonths,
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
      message: `已匯入 ${matched.length} 筆額度分配，並更新 ${recalc.updatedElderCount} 位長者的最新 BD03 額度。${
        recalc.updated ? `依新額度重算了 ${recalc.updated} 筆交通自付額，請核對月結收支。` : ''
      }${recalc.lockedMonths.length ? `下列月份已月結鎖定，金額未重算：${recalc.lockedMonths.join('、')}。` : ''}`,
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
      updatedElderCount: recalc.updatedElderCount,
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
