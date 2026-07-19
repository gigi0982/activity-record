import { FinanceType } from '@prisma/client';
import { getAllSites } from '@/config/sites';

export const INCOME_CATEGORIES = ['補助款', '交通補助款', '家屬自付款項'] as const;
export const EXPENSE_CATEGORIES = ['薪資', '交通薪水', '房租', '水電', '材料', '便當餐費', '便當', '交通', '清潔', '維修', '零用金', '雜支'] as const;

const SITE_ALIASES = getAllSites()
  .flatMap((site) => [
    { alias: site.id.toLowerCase(), siteId: site.id },
    { alias: site.name.toLowerCase(), siteId: site.id },
    ...(site.shortName ? [{ alias: site.shortName.toLowerCase(), siteId: site.id }] : []),
  ])
  .sort((a, b) => b.alias.length - a.alias.length);

export type ParsedLineReceiptDraft = {
  suggestedType: FinanceType | null;
  suggestedSiteId: string | null;
  suggestedCategory: string | null;
  suggestedAmount: number | null;
};

export function parseLineReceiptText(rawText: string): ParsedLineReceiptDraft {
  const text = rawText.trim();
  const normalizedText = text.toLowerCase();
  const amountMatch = text.match(/(?:^|[^\d.])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?:元|塊|$|[^\d.])/);
  const amount = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : null;
  const site = SITE_ALIASES.find((item) => normalizedText.includes(item.alias));
  const hasIncomeKeyword = normalizedText.includes('收入') || normalizedText.includes('補助') || normalizedText.includes('自付');
  const hasExpenseKeyword = normalizedText.includes('支出') || normalizedText.includes('發票') || normalizedText.includes('收據');
  const allCategories = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
  const category = allCategories.find((item) => text.includes(item)) ?? null;
  const isIncomeCategory = category ? INCOME_CATEGORIES.some((item) => item === category) : false;
  const isExpenseCategory = category ? EXPENSE_CATEGORIES.some((item) => item === category) : false;
  const suggestedType = hasIncomeKeyword || isIncomeCategory
    ? FinanceType.income
    : hasExpenseKeyword || isExpenseCategory || amount
      ? FinanceType.expense
      : null;

  return {
    suggestedType,
    suggestedSiteId: site?.siteId ?? null,
    suggestedCategory: category,
    suggestedAmount: typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : null,
  };
}

export function isValidLineReceiptCategory(type: FinanceType, category: string) {
  return type === FinanceType.income
    ? INCOME_CATEGORIES.some((item) => item === category)
    : EXPENSE_CATEGORIES.some((item) => item === category);
}
