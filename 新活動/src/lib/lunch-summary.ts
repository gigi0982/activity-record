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
};

export type LunchDaySummary = {
  date: string;
  total: number;
  details: LunchDayDetail[];
};

export type LunchWeekSummary = {
  week: string;
  weekLabel: string;
  total: number;
  days: LunchDaySummary[];
};

export type MonthlyLunchSummary = {
  total: number;
  weeks: LunchWeekSummary[];
};

const MEAL_MARKER_PATTERN = /\[quick:([^:\]]+):(meal|caregiverMeal)\]/;
const LUNCH_INCOME_CATEGORIES = new Set(['餐費收入', '外傭餐費收入']);

// 依快速登記的餐點紀錄(FinanceRecord 上的 [quick:elderId:meal] 標記)彙總每月／每週／每日便當份數，
// 供月結報表點擊展開查看明細。份數含長者餐與外傭餐(訂購便當的實際總份數)。
export function buildMonthlyLunchSummary(
  records: LunchAttendanceSourceRecord[],
  elders: LunchSummaryElder[]
): MonthlyLunchSummary {
  const elderNameById = new Map(elders.map((elder) => [elder.id, elder.name]));
  const dayMap = new Map<string, LunchDaySummary>();

  for (const record of records) {
    if (!LUNCH_INCOME_CATEGORIES.has(record.category)) continue;
    const match = record.description?.match(MEAL_MARKER_PATTERN);
    if (!match) continue;
    const [, elderId, kind] = match;
    const dateKey = formatDate(record.date);
    const day = dayMap.get(dateKey) ?? { date: dateKey, total: 0, details: [] };
    day.total += 1;
    day.details.push({
      elderId,
      elderName: elderNameById.get(elderId) ?? '未知長者',
      mealType: kind === 'caregiverMeal' ? 'caregiver' : 'elder',
    });
    dayMap.set(dateKey, day);
  }

  for (const day of dayMap.values()) {
    day.details.sort((a, b) => a.elderName.localeCompare(b.elderName, 'zh-Hant'));
  }

  const weekMap = new Map<string, LunchWeekSummary>();
  for (const day of dayMap.values()) {
    const week = getCurrentWeekInput(new Date(day.date));
    const weekSummary = weekMap.get(week) ?? { week, weekLabel: formatWeekLabel(week), total: 0, days: [] };
    weekSummary.total += day.total;
    weekSummary.days.push(day);
    weekMap.set(week, weekSummary);
  }

  const weeks = [...weekMap.values()]
    .map((weekSummary) => ({
      ...weekSummary,
      days: [...weekSummary.days].sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .sort((a, b) => a.week.localeCompare(b.week));

  const total = weeks.reduce((sum, week) => sum + week.total, 0);

  return { total, weeks };
}
