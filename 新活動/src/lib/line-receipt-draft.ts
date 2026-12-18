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
const LABELLED_AMOUNT = new RegExp(String.raw`金額[:：]?\s*(?:NT\$|\$)?\s*${AMOUNT}`, 'g');
// 數字後面接這些的是數量，不是錢（「支」排除「支出／支付」）。
const COUNTER = String.raw`份|個|張|箱|包|盒|瓶|袋|罐|台|位|人|次|趟|天|週|周|小時|公里|日|號|筆|項|件|顆|杯|碗|盤|桶|片|盆|套|支(?![出付])`;
// 單位只看同一行：跨行會把下一行開頭的「筆記本」「人事費」當成單位。
const GAP = String.raw`[^\S\r\n]*`;
// 一定不是這筆金額的數字，先拿掉：單價、收付現金與找零、電話與編號。
// 下面幾條 regex 的每段空白只讓一個子式吃：相鄰的可省略 \s* 會讓一長串空白比對失敗時耗時隨長度三次方成長。
const NEVER_AMOUNT = [
  new RegExp(String.raw`(?:每\s*(?:一\s*)?(?:${COUNTER}|本|冊|頁|組|雙|條|梯|堂|場)|單價[:：]?)\s*(?:金額[:：]?\s*)?(?:(?:NT\$|\$)\s*)?\d[\d,.]*\s*[元塊]?`, 'g'),
  /(?:[付收](?:現金?)?\s*(?:\$\s*)?\d[\d,]*(?:\s*[元塊])?[\s，,、]*找(?:零錢?|回)?|找(?:零錢?|回))[:：]?\s*(?:\$\s*)?\d[\d,]*\s*[元塊]?/g,
  /(?:電話|手機|統編|統一編號|單號|編號)[:：]?\s*\d[\d-]{6,}/g, // 7 碼以上才是號碼，「電話 800元」是電話費
  /(?<!\d)0\d{1,3}[- ]?\d{3,4}[- ]?\d{3,4}(?!\d)/g,
];
// 「合計300」不管有沒有寫元都算數。
const TOTAL_AMOUNT = new RegExp(
  String.raw`(共計?|合計|總計|總共|總額|總金額|實付)\s*(?:(?:金額[:：]?|[:：])\s*)?(?:(?:NT\$|\$)\s*)?${AMOUNT}(?!\d|[,.]\d)`,
  'g'
);
const QUANTITY_AFTER = new RegExp(String.raw`^(${GAP})(?:${COUNTER}|月|年|[/-])`);
// 「共」「總共」常接數量：後面緊接沒認得的字（「共100頁」）不當金額。
const UNKNOWN_UNIT_AFTER = /^(?![元塊整正]|支出|支付|收入)[A-Za-z\u3400-\u9fff]/;
const NOT_AMOUNT = [
  /[A-Za-z]{2}-?\d{8}/g, // 發票號碼
  /\d{2,4}[-/.年]\d{1,2}[-/.月]\d{1,2}[日號]?/g,
  /\d{1,2}[/月]\d{1,2}[日號]?/g,
  /\d{1,2}:\d{2}/g,
  new RegExp(String.raw`\d+${GAP}(?:年度?|月份?|${COUNTER})`, 'g'),
];

function amountsIn(text: string, pattern: RegExp) {
  return [...text.matchAll(pattern)].map((match) => Number((match[1] ?? match[2] ?? match[0]).replace(/,/g, '')));
}

/** 只有能確定是哪個數字時才帶金額；有歧義寧可留白讓人填，會計常照預填值直接確認。 */
function parseReceiptAmount(rawText: string) {
  const text = NEVER_AMOUNT.reduce((rest, pattern) => rest.replace(pattern, ' '), rawText);
  const totals: number[] = [];
  const paid: number[] = [];
  // 接在「合計」類字後面、被排除但其實可能是金額的數字：結果比它小就不猜。
  const doubtful: { value: number; yieldsToLabel: boolean }[] = [];
  const rest = text.replace(TOTAL_AMOUNT, (match: string, word: string, digits: string, offset: number) => {
    const after = text.slice(offset + match.length);
    const value = Number(digits.replace(/,/g, ''));
    const countWord = /^總?共$/.test(word) && !/金額|\$/.test(match);
    const counter = QUANTITY_AFTER.exec(after);
    if (!counter && !(countWord && UNKNOWN_UNIT_AFTER.test(after))) {
      (word === '實付' ? paid : totals).push(value);
      return match;
    }
    // 「共3份」緊接認得的單位，確定是數量。
    if (!(countWord && counter && !counter[1])) doubtful.push({ value, yieldsToLabel: countWord });
    return ' ';
  });
  const marked = amountsIn(rest, MARKED_AMOUNT);
  const others = amountsIn(NOT_AMOUNT.reduce((left, pattern) => left.replace(pattern, ' '), rest), new RegExp(AMOUNT, 'g'));
  const candidates = paid.length ? paid : totals.length ? totals : marked.length ? marked : others;
  const values = new Set(candidates);
  const [amount] = values;
  if (values.size !== 1 || !(amount > 0)) return null;
  // 實付比合計多，多半寫的是付出去的現金。
  if (paid.length && totals.some((value) => value < amount)) return null;
  // 「合計」抓到的比文中另一個金額小，多半抓到的是沒認得的數量。
  if (!paid.length && totals.length && [...marked, ...others].some((value) => value > amount)) return null;
  const labelled = amountsIn(rest, LABELLED_AMOUNT).includes(amount);
  if (doubtful.some((item) => item.value > amount && !(item.yieldsToLabel && labelled))) return null;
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
