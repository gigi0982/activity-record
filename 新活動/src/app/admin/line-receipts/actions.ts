'use server';

import { revalidatePath } from 'next/cache';
import { FinanceType } from '@prisma/client';
import { canAccessSite } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit-log';
import { getAllSites } from '@/config/sites';
import { isValidLineReceiptCategory } from '@/lib/line-receipt-draft';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';
import { BILLING_TX } from '@/lib/billing-lock';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';

const validSiteIds = new Set(getAllSites().map((site) => site.id));

function assertFinanceAdmin(user: Awaited<ReturnType<typeof requireUser>>) {
  if (user.role !== 'superAdmin' && user.role !== 'financeAdmin') throw new Error('FORBIDDEN');
}

function parseDateInput(value: FormDataEntryValue | null) {
  const rawDate = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) throw new Error('日期格式錯誤');

  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) throw new Error('日期格式錯誤');
  return date;
}

function parseAmountInput(value: FormDataEntryValue | null) {
  const rawAmount = String(value || '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(rawAmount)) throw new Error('金額格式錯誤');

  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('金額必須大於 0');
  return amount;
}

export async function confirmLineReceiptDraft(draftId: string, formData: FormData) {
  const user = await requireUser();
  assertFinanceAdmin(user);

  const siteId = String(formData.get('siteId') || '').trim();
  const typeInput = String(formData.get('type') || '').trim();
  const category = String(formData.get('category') || '').trim();
  const description = String(formData.get('description') || '').trim();
  const date = parseDateInput(formData.get('date'));
  const amount = parseAmountInput(formData.get('amount'));

  if (!validSiteIds.has(siteId)) throw new Error('據點格式錯誤');
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
  if (typeInput !== FinanceType.expense && typeInput !== FinanceType.income) throw new Error('類型格式錯誤');

  const type = typeInput as FinanceType;
  if (!isValidLineReceiptCategory(type, category)) throw new Error('分類格式錯誤');

  const result = await prisma.$transaction(async (tx) => {
    await assertDateNotMonthlyLocked(tx, siteId, date, 'finance');

    // 先以「仍待處理」為條件搶下草稿：兩人同時確認時，後到的會等前一筆提交後拿到 0 筆。
    const claimed = await tx.lineReceiptDraft.updateMany({
      where: { id: draftId, status: 'pending' },
      data: {
        status: 'confirmed',
        confirmedAt: new Date(),
        confirmedBy: user.name,
        suggestedType: type,
        suggestedSiteId: siteId,
        suggestedCategory: category,
        suggestedAmount: amount,
      },
    });
    if (claimed.count === 0) throw new Error('草稿不存在或已處理');
    const draft = await tx.lineReceiptDraft.findUniqueOrThrow({ where: { id: draftId } });

    const record = await tx.financeRecord.create({
      data: {
        siteId,
        type,
        category,
        amount,
        date,
        description: description || draft.rawText || null,
        createdBy: user.name,
      },
    });

    return { draft, record };
  }, BILLING_TX);

  await writeAuditLog({
    action: 'lineReceiptDraft.confirm',
    siteId,
    targetType: 'lineReceiptDraft',
    targetId: draftId,
    user,
    metadata: {
      financeRecordId: result.record.id,
      messageType: result.draft.messageType,
      lineUserId: result.draft.lineUserId,
      type,
      category,
      amount,
      date,
    },
    severity: 'info',
  });

  revalidatePath('/admin/line-receipts');
  revalidatePath('/admin/finance');
  revalidatePath(`/${siteId}/expense`);
  revalidatePath(`/${siteId}/fees`);
}

export async function ignoreLineReceiptDraft(draftId: string) {
  const user = await requireUser();
  assertFinanceAdmin(user);

  const claimed = await prisma.lineReceiptDraft.updateMany({
    where: { id: draftId, status: 'pending' },
    data: {
      status: 'ignored',
      confirmedAt: new Date(),
      confirmedBy: user.name,
    },
  });
  if (claimed.count === 0) throw new Error('草稿不存在或已處理');
  const draft = await prisma.lineReceiptDraft.findUniqueOrThrow({ where: { id: draftId } });

  await writeAuditLog({
    action: 'lineReceiptDraft.ignore',
    siteId: draft.suggestedSiteId,
    targetType: 'lineReceiptDraft',
    targetId: draftId,
    user,
    metadata: {
      messageType: draft.messageType,
      lineUserId: draft.lineUserId,
    },
    severity: 'warning',
  });

  revalidatePath('/admin/line-receipts');
}
