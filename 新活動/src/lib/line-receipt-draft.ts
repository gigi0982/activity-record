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

const AMOUNT = String.raw`((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)`;
const MARKED_AMOUNT = new RegExp(String.raw`(?:\$|金額[:：]?)\s*${AMOUNT}|${AMOUNT}\s*[元塊]`, 'g');
// 數字後面接這些的是數量，不是錢（「支」排除「支出／支付」）。
const COUNTER = String.raw`份|個|張|箱|包|盒|瓶|袋|罐|台|位|人|次|趟|天|週|周|小時|公里|日|號|筆|項|件|顆|杯|碗|盤|桶|片|盆|套|支(?![出付])`;
// 「合計300」不管有沒有寫元都算數；後面接單位或斜線的是份數、日期（「共3份」）。
const TOTAL_AMOUNT = new RegExp(
  String.raw`(?:共計?|合計|總計|總共|總額|總金額|實付)\s*(?:金額)?[:：]?\s*(?:NT\$|\$)?\s*${AMOUNT}(?!\d|[,.]\d|\s*(?:${COUNTER}|月|年|[/-]))`,
  'g'
);
const NOT_AMOUNT = [
  /[A-Za-z]{2}-?\d{8}/g, // 發票號碼
  /\d{2,4}[-/.年]\d{1,2}[-/.月]\d{1,2}[日號]?/g,
  /\d{1,2}[/月]\d{1,2}[日號]?/g,
  /\d{1,2}:\d{2}/g,
  new RegExp(String.raw`\d+\s*(?:年度?|月份?|${COUNTER})`, 'g'),
];

/** 只有能確定是哪個數字時才帶金額；有歧義寧可留白讓人填，會計常照預填值直接確認。 */
function parseReceiptAmount(text: string) {
  const totals = [...text.matchAll(TOTAL_AMOUNT)].map((match) => match[1]);
  const marked = [...text.matchAll(MARKED_AMOUNT)].map((match) => match[1] ?? match[2]);
  const others = NOT_AMOUNT.reduce((rest, pattern) => rest.replace(pattern, ' '), text).match(new RegExp(AMOUNT, 'g')) ?? [];
  const toNumber = (value: string) => Number(value.replace(/,/g, ''));
  const candidates = totals.length ? totals : marked.length ? marked : others;
  const values = new Set(candidates.map(toNumber));
  const [amount] = values;
  if (values.size !== 1 || !(amount > 0)) return null;
  // 「合計」抓到的比文中另一個金額小，多半抓到的是沒認得的數量：不猜。
  if (totals.length && [...marked, ...others].some((value) => toNumber(value) > amount)) return null;
  return amount;
}

export function parseLineReceiptText(rawText: string): ParsedLineReceiptDraft {
  const text = rawText.trim();
  const normalizedText = text.toLowerCase();
  const amount = parseReceiptAmount(text);
  const site = SITE_ALIASES.find((item) => normalizedText.includes(item.alias));
  const hasIncomeKeyword = normalizedText.includes('收入') || normalizedText.includes('補助') || normalizedText.includes('自付');
  const hasExpenseKeyword = normalizedText.includes('支出') || normalizedText.includes('發票') || normalizedText.includes('收據');
  // 長的先比：「交通補助款」不能被「交通」或「補助款」搶走。
  const allCategories = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].sort((a, b) => b.length - a.length);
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
    suggestedAmount: amount,
  };
}

export function isValidLineReceiptCategory(type: FinanceType, category: string) {
  return type === FinanceType.income
    ? INCOME_CATEGORIES.some((item) => item === category)
    : EXPENSE_CATEGORIES.some((item) => item === category);
}
