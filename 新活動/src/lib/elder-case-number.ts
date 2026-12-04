import type { Prisma } from '@prisma/client';

/**
 * 清冊匯入、手動新增與修改主檔排同一個據點建檔鎖，檢查到寫入之間插不進另一筆。
 * 要在鎖任何長者列之前取得，各路徑的上鎖順序才一致。
 */
export async function lockElderRegistry(tx: Prisma.TransactionClient, siteId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`elder-import:${siteId}`}))`;
}

/** 同據點的在案長者個案編號不可重複（結案、停用的不算，沒填不限）。呼叫前要先 lockElderRegistry。 */
export async function assertCaseNumberAvailable(
  tx: Prisma.TransactionClient,
  siteId: string,
  caseNumber: string | null,
  selfId?: string
) {
  if (!caseNumber) return;
  const holder = await tx.elder.findFirst({
    where: { siteId, caseNumber, isActive: true, ...(selfId ? { id: { not: selfId } } : {}) },
    select: { name: true },
  });
  if (!holder) return;

  throw new Error(
    `個案編號 ${caseNumber} 已由在案長者「${holder.name}」使用，這次沒有儲存。若是同一人，請到名單編輯該筆資料；若是不同人，請核對個案編號。`
  );
}
