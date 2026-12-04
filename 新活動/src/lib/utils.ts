/** 格式化日期為 YYYY-MM-DD */
export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toISOString().split('T')[0];
}

/** 台灣業務日期（YYYY-MM-DD）。台灣沒有日光節約時間，固定 UTC+8，結果與主機時區無關。 */
export function todayTW(now = new Date()): string {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 台灣今天的 UTC 午夜，可直接與 @db.Date 欄位及「只看日期」的計算比較。 */
export function todayTWDate(now = new Date()): Date {
  return new Date(`${todayTW(now)}T00:00:00.000Z`);
}

/** 取得當月起迄（UTC 午夜，對應 @db.Date 欄位） */
export function getMonthRange(ym: string): { start: Date; end: Date } {
  const [year, month] = ym.split('-').map(Number);
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}

export function getQuarterRange(year: number, quarter: number): { start: Date; end: Date } {
  const startMonth = (quarter - 1) * 3;
  return {
    start: new Date(Date.UTC(year, startMonth, 1)),
    end: new Date(Date.UTC(year, startMonth + 3, 1)),
  };
}

export function getWeekRange(week: string): { start: Date; end: Date; displayEnd: Date } {
  const match = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!match) {
    throw new Error('週次格式錯誤');
  }
  const year = Number(match[1]);
  const weekNo = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - jan4Day + 1 + (weekNo - 1) * 7);
  const friday = new Date(monday);
  friday.setUTCDate(monday.getUTCDate() + 4);
  return {
    start: monday,
    end: new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 5)),
    displayEnd: friday,
  };
}

export function getCurrentWeekInput(referenceDate = todayTWDate()) {
  const date = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatWeekLabel(week: string) {
  const { start, displayEnd } = getWeekRange(week);
  return `${start.toISOString().split('T')[0]} ～ ${displayEnd.toISOString().split('T')[0]}`;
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
