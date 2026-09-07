import { formatDate, formatWeekLabel, getCurrentWeekInput } from './utils';

export type LunchAttendanceSourceRecord = {
  date: Date | string;
  category: string;
  description: string | null;
};

export type LunchSummaryElder = {
  id: string;
  name: string;
};

export type LunchMealType = 'elder' | 'caregiver';

export type LunchDayDetail = {
  elderId: string;
  elderName: string;
  mealType: LunchMealType;
  vendorLabel: string;
};

/** 各廠商份數，用來排訂餐數量。 */
export type LunchVendorCount = {
  source: string;
  label: string;
  count: number;
};

export type LunchDaySummary = {
  date: string;
  total: number;
  vendors: LunchVendorCount[];
  details: LunchDayDetail[];
};

export type LunchWeekSummary = {
  week: string;
  weekLabel: string;
  total: number;
  vendors: LunchVendorCount[];
  days: LunchDaySummary[];
};

export type MonthlyLunchSummary = {
  total: number;
  vendors: LunchVendorCount[];
  weeks: LunchWeekSummary[];
};

const MEAL_MARKER_PATTERN = /\[quick:([^:\]]+):(meal|caregiverMeal)\]/;
const MEAL_SOURCE_PATTERN = /\[mealSource:([^\]]+)\]/;
const LUNCH_INCOME_CATEGORIES = new Set(['餐費收入', '外傭餐費收入']);
const UNKNOWN_VENDOR_SOURCE = '__unknown__';
const UNKNOWN_VENDOR_LABEL = '未指定來源';

/** 把明細依來源彙總成份數，並以份數由多到少排序，方便直接照著訂餐。 */
function countVendors(details: { source: string; vendorLabel: string }[]): LunchVendorCount[] {
  const counts = new Map<string, LunchVendorCount>();
  for (const detail of details) {
    const current = counts.get(detail.source);
    if (current) current.count += 1;
    else counts.set(detail.source, { source: detail.source, label: detail.vendorLabel, count: 1 });
  }
  return [...counts.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-Hant')
  );
}

// 依快速登記的餐點紀錄(FinanceRecord 上的 [quick:elderId:meal] 標記)彙總每月／每週／每日便當份數，
// 供月結報表點擊展開查看明細。份數含長者餐與外傭餐(訂購便當的實際總份數)。
export function buildMonthlyLunchSummary(
  records: LunchAttendanceSourceRecord[],
  elders: LunchSummaryElder[],
  mealSourceLabels: Record<string, string> = {}
): MonthlyLunchSummary {
  const elderNameById = new Map(elders.map((elder) => [elder.id, elder.name]));
  // 保留來源代碼供彙總，顯示時才換成廠商名稱（歷史紀錄用 vendorA/vendorB，新資料用廠商 id）。
  const dayDetails = new Map<string, (LunchDayDetail & { source: string })[]>();

  for (const record of records) {
    if (!LUNCH_INCOME_CATEGORIES.has(record.category)) continue;
    const match = record.description?.match(MEAL_MARKER_PATTERN);
    if (!match) continue;
    const [, elderId, kind] = match;
    const source = record.description?.match(MEAL_SOURCE_PATTERN)?.[1] ?? UNKNOWN_VENDOR_SOURCE;
    const dateKey = formatDate(record.date);
    const details = dayDetails.get(dateKey) ?? [];
    details.push({
      elderId,
      elderName: elderNameById.get(elderId) ?? '未知長者',
      mealType: kind === 'caregiverMeal' ? 'caregiver' : 'elder',
      source,
      vendorLabel: mealSourceLabels[source] ?? (source === UNKNOWN_VENDOR_SOURCE ? UNKNOWN_VENDOR_LABEL : source),
    });
    dayDetails.set(dateKey, details);
  }

  const days: LunchDaySummary[] = [...dayDetails.entries()]
    .map(([date, details]) => ({
      date,
      total: details.length,
      vendors: countVendors(details),
      details: [...details].sort((a, b) => a.elderName.localeCompare(b.elderName, 'zh-Hant')),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const weekMap = new Map<string, { week: string; weekLabel: string; days: LunchDaySummary[] }>();
  for (const day of days) {
    const week = getCurrentWeekInput(new Date(day.date));
    const entry = weekMap.get(week) ?? { week, weekLabel: formatWeekLabel(week), days: [] };
    entry.days.push(day);
    weekMap.set(week, entry);
  }

  const allDetails = days.flatMap((day) => day.details as (LunchDayDetail & { source: string })[]);
  const weeks: LunchWeekSummary[] = [...weekMap.values()]
    .map((entry) => ({
      week: entry.week,
      weekLabel: entry.weekLabel,
      total: entry.days.reduce((sum, day) => sum + day.total, 0),
      vendors: countVendors(
        entry.days.flatMap((day) => day.details as (LunchDayDetail & { source: string })[])
      ),
      days: entry.days,
    }))
    .sort((a, b) => a.week.localeCompare(b.week));

  return {
    total: allDetails.length,
    vendors: countVendors(allDetails),
    weeks,
  };
}
