'use server';

import { revalidatePath } from 'next/cache';
import { FinanceType } from '@prisma/client';
import { getAllSites } from '@/config/sites';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';
import { canAccessSite } from '@/lib/auth';
import {
  canAccessExpenseCategory,
  canAccessIncomeCategory,
  canManageAllExpenseCategories,
} from '@/lib/expense-visibility';
import { assertDateNotMonthlyLocked } from '@/lib/monthly-lock-server';
import { BILLING_TX } from '@/lib/billing-lock';
import { DRIVER_SALARY_CATEGORY, syncDriverDailyExpense } from '@/lib/driver-expense';
import { writeAuditLog } from '@/lib/audit-log';
import {
  getQuickMealSourceLabels,
  QUICK_AUTO_CREATED_BY,
  QUICK_MEAL_SOURCE_LABELS,
  formatQuickMealSourceMarker,
  type QuickMealSource,
} from '@/lib/quick-registration';

const INCOME_CATEGORIES = new Set(['補助款', '交通補助款', '家屬自付款項']);
const LUNCH_EXPENSE_CATEGORIES = new Set(['便當餐費', '便當']);

type LunchExpenseTarget = 'elder' | 'caregiver' | 'mixed' | 'special';

function guard(siteId: string, user: Awaited<ReturnType<typeof requireUser>>) {
  if (!canAccessSite(user, siteId)) throw new Error('FORBIDDEN');
}

function parseAmountCents(formData: FormData) {
  const rawAmount = String(formData.get('amount') || '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(rawAmount)) throw new Error('金額格式錯誤');

  const [dollars, cents = ''] = rawAmount.split('.');
  const amountCents = Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error('金額必須大於 0');

  return amountCents;
}

function parseRecordDate(formData: FormData) {
  const date = String(formData.get('date') || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('日期格式錯誤');

  const recordDate = new Date(date);
  if (Number.isNaN(recordDate.getTime())) throw new Error('日期格式錯誤');

  return recordDate;
}

function amountFromCents(cents: number) {
  return cents / 100;
}

function parsePositiveNumber(rawValue: string, errorMessage: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(rawValue)) throw new Error(errorMessage);
  const value = Number(rawValue);
  if (!Number.isFinite(value) || value <= 0) throw new Error(errorMessage);
  return value;
}

function parsePositiveInteger(rawValue: string, errorMessage: string) {
  if (!/^\d+$/.test(rawValue)) throw new Error(errorMessage);
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(errorMessage);
  return value;
}

function getLunchTargetLabel(target: LunchExpenseTarget) {
  switch (target) {
    case 'elder':
      return '長者餐';
    case 'caregiver':
      return '外傭餐';
    case 'mixed':
      return '長者/外傭混合';
    case 'special':
      return '特殊餐';
  }
}

function formatUnitPrice(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

type LunchVendorSource = Exclude<QuickMealSource, '' | 'selfPurchase'>;

// vendors：廠商管理目前啟用中的長餐+外餐廠商，用來讓手動輸入的便當店家名稱
// 對應到跟快速登記相同的廠商 id，餐費核對(月結報表)才能正確鉤稽份數。
function resolveLunchVendorSource(
  siteId: string,
  rawSource: string,
  rawVendorLabel: string,
  vendors: { id: string; name: string }[]
) {
  const sourceText = rawSource.trim();
  const vendorLabel = rawVendorLabel.trim();
  const normalizedSource = sourceText.toLowerCase();
  const mealSourceLabels = getQuickMealSourceLabels(siteId);

  if (!sourceText && !vendorLabel) return null;

  const matchedVendor = vendors.find(
    (vendor) => vendor.name === sourceText || vendor.name === vendorLabel
  );
  if (matchedVendor) {
    return {
      source: matchedVendor.id as LunchVendorSource,
      label: vendorLabel && vendorLabel !== matchedVendor.name
        ? `${matchedVendor.name}（${vendorLabel}）`
        : matchedVendor.name,
    };
  }

  if (
    sourceText === 'vendorA' ||
    sourceText === QUICK_MEAL_SOURCE_LABELS.vendorA ||
    sourceText === mealSourceLabels.vendorA ||
    normalizedSource === 'a便當' ||
    sourceText === '廠商A' ||
    sourceText === '店家A'
  ) {
    return {
      source: 'vendorA' as LunchVendorSource,
      label: vendorLabel ? `${mealSourceLabels.vendorA}（${vendorLabel}）` : mealSourceLabels.vendorA,
    };
  }

  if (
    sourceText === 'vendorB' ||
    sourceText === QUICK_MEAL_SOURCE_LABELS.vendorB ||
    sourceText === mealSourceLabels.vendorB ||
    normalizedSource === 'b便當' ||
    sourceText === '廠商B' ||
    sourceText === '店家B'
  ) {
    return {
      source: 'vendorB' as LunchVendorSource,
      label: vendorLabel ? `${mealSourceLabels.vendorB}（${vendorLabel}）` : mealSourceLabels.vendorB,
    };
  }

  return {
    source: 'other' as LunchVendorSource,
    label: vendorLabel || (sourceText === 'other' ? '其他便當' : sourceText),
  };
}

async function buildLunchExpenseDescription(siteId: string, formData: FormData, amount: number, category: string) {
  const rawDescription = String(formData.get('description') || '').trim();
  if (!LUNCH_EXPENSE_CATEGORIES.has(category)) return rawDescription || null;

  const rawSource = String(formData.get('lunchSource') || '').trim();
  const rawVendorLabel = String(formData.get('lunchVendorLabel') || '').trim();
  const rawTarget = String(formData.get('lunchTarget') || '').trim();
  const rawUnitPrice = String(formData.get('lunchUnitPrice') || '').trim();
  const rawCount = String(formData.get('lunchCount') || '').trim();
  const hasStructuredLunchFields = [
    rawSource,
    rawVendorLabel,
    rawTarget,
    rawUnitPrice,
    rawCount,
  ].some(Boolean);
  if (!hasStructuredLunchFields) return rawDescription || null;
  const vendors = await prisma.mealVendor.findMany({
    where: { siteId, isActive: true },
    select: { id: true, name: true },
  });
  const vendorSource = resolveLunchVendorSource(siteId, rawSource, rawVendorLabel, vendors);
  if (!vendorSource) throw new Error('便當店家不可空白');
  if (
    rawTarget !== 'elder' &&
    rawTarget !== 'caregiver' &&
    rawTarget !== 'mixed' &&
    rawTarget !== 'special'
  ) {
    throw new Error('便當對象格式錯誤');
  }

  const unitPrice = parsePositiveNumber(rawUnitPrice, '便當單價格式錯誤');
  const count = parsePositiveInteger(rawCount, '便當份數格式錯誤');
  const expectedAmount = Number((unitPrice * count).toFixed(2));
  if (Math.abs(amount - expectedAmount) > 0.009) {
    throw new Error(`便當金額與單價份數不符，應為 ${expectedAmount.toFixed(2)} 元`);
  }

  const structuredDescription = `${vendorSource.label}－${getLunchTargetLabel(rawTarget)}，${formatUnitPrice(unitPrice)}元 × ${count}份 ${formatQuickMealSourceMarker(vendorSource.source)}`;
  return rawDescription ? `${structuredDescription}；${rawDescription}` : structuredDescription;
}

export async function createFinance(siteId: string, formData: FormData) {
  const user = await requireUser();
  guard(siteId, user);

  const typeInput = String(formData.get('type') || 'expense').trim();
  if (typeInput !== 'expense' && typeInput !== 'income') throw new Error('類型格式錯誤');
  const type = typeInput as FinanceType;
  const category = String(formData.get('category') || '').trim();
  const amount = Number(formData.get('amount') || 0);
  const date = String(formData.get('date') || '');
  if (!category || !amount || !date) throw new Error('必填欄位不可空白');
  // 收入與支出各有自己的分類清單，必須分開判斷，否則收入永遠比對不到而被拒絕。
  const categoryAllowed =
    type === 'income'
      ? canAccessIncomeCategory(user.role, category)
      : canManageAllExpenseCategories(user.role) || canAccessExpenseCategory(user.role, category);
  if (!categoryAllowed) {
    throw new Error(
      type === 'income'
        ? `目前的帳號權限無法登記「${category}」收入`
        : '據點帳號目前只能登記零用金收入或支出'
    );
  }
  const description = await buildLunchExpenseDescription(siteId, formData, amount, category);

  const recordDate = new Date(date);
  await prisma.$transaction(async (tx) => {
    await assertDateNotMonthlyLocked(tx, siteId, recordDate, 'finance');
    await tx.financeRecord.create({
      data: {
        siteId,
        type,
        category,
        amount,
        date: recordDate,
        description,
        createdBy: user.name,
      },
    });
  }, BILLING_TX);

  revalidatePath(`/${siteId}/expense`);
  revalidatePath(`/${siteId}/fees`);
}

export async function createQuickAccounting(formData: FormData) {
  const user = await requireUser();
  if (user.role !== 'superAdmin') throw new Error('FORBIDDEN');

  const typeInput = String(formData.get('type') || 'expense');
  if (typeInput !== 'expense' && typeInput !== 'income') throw new Error('類型格式錯誤');

  const type = typeInput as FinanceType;
  const category = String(formData.get('category') || '').trim();
  const amountCents = parseAmountCents(formData);
  const recordDate = parseRecordDate(formData);
  const description = String(formData.get('description') || '').trim();
  const validSiteIds = new Set(getAllSites().map((site) => site.id));
  const selectedSiteIds = (type === 'expense' ? formData.getAll('siteIds') : [formData.get('siteId')])
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  const fallbackSiteId = String(formData.get('siteId') || '').trim();
  const siteIds = Array.from(new Set(selectedSiteIds.length > 0 ? selectedSiteIds : [fallbackSiteId].filter(Boolean)));

  if (!category || siteIds.length === 0) throw new Error('必填欄位不可空白');
  if (type === 'income' && !INCOME_CATEGORIES.has(category)) throw new Error('收入分類格式錯誤');

  siteIds.forEach((siteId) => {
    if (!validSiteIds.has(siteId)) throw new Error('據點格式錯誤');
    guard(siteId, user);
  });

  const splitCount = type === 'expense' ? siteIds.length : 1;
  const baseCents = Math.floor(amountCents / splitCount);
  const remainderCents = amountCents % splitCount;

  await prisma.$transaction(async (tx) => {
    // 依排序後的順序上鎖（和 BD03 匯入相同），多據點分攤才不會互卡。
    for (const siteId of [...siteIds].sort()) await assertDateNotMonthlyLocked(tx, siteId, recordDate, 'finance');

    for (const [index, siteId] of siteIds.entries()) {
      const shareCents = type === 'expense' ? baseCents + (index < remainderCents ? 1 : 0) : amountCents;
      const splitNote =
        type === 'expense' && splitCount > 1
          ? `總額 ${amountFromCents(amountCents).toFixed(2)} 元，均分 ${splitCount} 據點，本據點 ${amountFromCents(shareCents).toFixed(2)} 元。`
          : '';
      const finalDescription = [splitNote, description].filter(Boolean).join(' ');

      await tx.financeRecord.create({
        data: {
          siteId,
          type,
          category,
          amount: amountFromCents(shareCents),
          date: recordDate,
          description: finalDescription || null,
          createdBy: user.name,
        },
      });
    }
  }, BILLING_TX);

  siteIds.forEach((siteId) => {
    revalidatePath(`/${siteId}/expense`);
    revalidatePath(`/${siteId}/fees`);
  });
  revalidatePath('/admin/finance');
}

export async function deleteFinance(siteId: string, id: string) {
  const user = await requireUser();
  guard(siteId, user);
  const r = await prisma.financeRecord.findUnique({ where: { id } });
  if (!r || r.siteId !== siteId) throw new Error('NOT_FOUND');
  if (!canManageAllExpenseCategories(user.role) && !canAccessExpenseCategory(user.role, r.category)) {
    throw new Error('FORBIDDEN');
  }
  await prisma.$transaction(async (tx) => {
    await assertDateNotMonthlyLocked(tx, siteId, r.date, 'finance');
    // 自動計算的駕駛薪資跟著車趟走：車趟還在就不能只刪支出，否則週薪單有付、帳上沒有。
    const derivedFromTrips = r.category === DRIVER_SALARY_CATEGORY && r.createdBy === QUICK_AUTO_CREATED_BY;
    if (derivedFromTrips && (await tx.driverTrip.count({ where: { siteId, date: r.date } })) > 0) {
      throw new Error('這筆駕駛薪資是依當日車趟自動計算的，請到司機報表或快速登記更正車趟。');
    }
    await tx.financeRecord.delete({ where: { id } });
    // 人工薪資會取代自動薪資：刪掉後當日若還有車趟，要補回依車趟計算的支出。
    if (r.category === DRIVER_SALARY_CATEGORY && !derivedFromTrips) await syncDriverDailyExpense(tx, siteId, r.date);
  }, BILLING_TX);
  await writeAuditLog({
    action: 'finance.delete',
    siteId,
    targetType: 'financeRecord',
    targetId: id,
    user,
    metadata: {
      type: r.type,
      category: r.category,
      amount: r.amount,
      date: r.date,
      description: r.description,
    },
    severity: 'critical',
  });
  revalidatePath(`/${siteId}/expense`);
  revalidatePath(`/${siteId}/fees`);
}
