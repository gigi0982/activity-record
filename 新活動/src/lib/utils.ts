/** 格式化日期為 YYYY-MM-DD */
export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toISOString().split('T')[0];
}

/** 取得今天日期（台北時區） */
export function todayTW(): string {
  const now = new Date();
  const taipei = new Date(now.getTime() + (8 * 60 - now.getTimezoneOffset()) * 60000);
  return taipei.toISOString().split('T')[0];
}

/** 取得當月起迄 */
export function getMonthRange(ym: string): { start: Date; end: Date } {
  const [year, month] = ym.split('-').map(Number);
  return {
    start: new Date(year, month - 1, 1),
    end: new Date(year, month, 1),
  };
}

/** 血壓狀態 */
export function getBPStatus(systolic?: number | null, diastolic?: number | null): string | null {
  if (!systolic || !diastolic) return null;
  if (systolic >= 140 || diastolic >= 90) return '高血壓';
  if (systolic >= 130 || diastolic >= 85) return '偏高';
  if (systolic < 90 || diastolic < 60) return '偏低';
  return '正常';
}

/** 體溫狀態 */
export function getTempStatus(temp?: number | null): string | null {
  if (!temp) return null;
  if (temp >= 38) return '發燒';
  if (temp >= 37.5) return '微燒';
  if (temp < 35.5) return '偏低';
  return '正常';
}

/** 合併 className */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
