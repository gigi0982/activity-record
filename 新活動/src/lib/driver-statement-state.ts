import { LineConfigurationError, LinePushError } from './line';

// ponytail: 發送狀態以標記存在 responseNote，避免替 enum 加值做資料庫遷移；狀態再變多就改成獨立欄位。
export type DriverSendState = 'pending' | 'accepted' | 'failed' | 'unknown';

export function driverSendNote(state: Exclude<DriverSendState, 'accepted'>, detail: string) {
  return `[send:${state}] ${detail}`.slice(0, 300);
}

/** 司機一旦回覆（status 不再是 sent）就代表已送達。 */
export function getDriverSendState(statement: { status: string; responseNote: string | null }): DriverSendState {
  if (statement.status !== 'sent') return 'accepted';
  const marker = statement.responseNote?.match(/^\[send:(pending|failed|unknown)\]/)?.[1];
  return (marker as DriverSendState | undefined) ?? 'accepted';
}

export function stripDriverSendMarker(note: string | null) {
  return note?.replace(/^\[send:\w+\]\s*/, '') ?? null;
}

/** 明確被拒（確定沒送出，可安全補送）與結果不明（可能已送出，不可自動重送）要分開。 */
export function classifyLinePushError(error: unknown): 'failed' | 'unknown' {
  if (error instanceof LineConfigurationError) return 'failed';
  if (error instanceof LinePushError && error.status < 500) return 'failed';
  return 'unknown';
}

export type DriverStatementContent = {
  totalFee: number;
  days: { date: string; fee: number; tripCount: number }[];
  details: { id: string; fee: number; elderName?: string | null }[];
};

/**
 * 薪資單內容指紋：總額、每日金額與趟數、車趟組成與長者姓名都相同才算同一份。
 * 沒有車趟的日子不列入，週薪改為含週末之前發出的單，週末沒有車趟時仍然有效。
 * 補登／刪除車趟、改車資、費率或保底變動、更正長者姓名都會讓它不同，用來判斷舊薪資單是否已過期。
 */
export function driverStatementFingerprint(content: DriverStatementContent) {
  return JSON.stringify([
    Number(content.totalFee),
    content.days.filter((day) => day.tripCount > 0 || Number(day.fee) !== 0).map((day) => [day.date, Number(day.fee), day.tripCount]),
    content.details
      .map((trip) => [trip.id, Number(trip.fee), trip.elderName ?? null])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  ]);
}

export type DriverPayResponse = 'ack' | 'confirm' | 'issue';

/** 只允許往前的回覆；舊連結、重新整理或重複送出都不會改掉既有回覆。 */
export const DRIVER_RESPONSE_RULES = {
  ack: { from: ['sent'], status: 'acknowledged', note: '司機已確認收悉週薪卡片' },
  confirm: { from: ['sent', 'acknowledged', 'issue'], status: 'confirmed', note: '司機確認薪資無誤' },
  issue: { from: ['sent', 'acknowledged'], status: 'issue', note: '司機回報薪資異常，請核對' },
} as const;

export function canRespondFrom(status: string, response: DriverPayResponse) {
  return (DRIVER_RESPONSE_RULES[response].from as readonly string[]).includes(status);
}
