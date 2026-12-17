export type WelfareStatus = 'general' | 'mid_low' | 'low_income';

export const BD03_TRANSPORT_UNIT_FEE = 115;

export const WELFARE_STATUS_OPTIONS: {
  value: WelfareStatus;
  label: string;
  copayRate: number;
}[] = [
  { value: 'general', label: '一般戶', copayRate: 0.16 },
  { value: 'mid_low', label: '中低收入戶', copayRate: 0.05 },
  { value: 'low_income', label: '低收入戶', copayRate: 0 },
];

const WELFARE_STATUS_VALUES = new Set(WELFARE_STATUS_OPTIONS.map((option) => option.value));

export function normalizeWelfareStatus(value: unknown): WelfareStatus {
  return typeof value === 'string' && WELFARE_STATUS_VALUES.has(value as WelfareStatus)
    ? (value as WelfareStatus)
    : 'general';
}

export function parseWelfareStatus(value: unknown): WelfareStatus | null {
  if (!value) return null;
  if (typeof value === 'string' && WELFARE_STATUS_VALUES.has(value as WelfareStatus)) {
    return value as WelfareStatus;
  }
  throw new Error('身份別格式錯誤');
}

export function getWelfareStatusLabel(value: unknown) {
  const normalized = normalizeWelfareStatus(value);
  return WELFARE_STATUS_OPTIONS.find((option) => option.value === normalized)?.label ?? '一般戶';
}

export function getWelfareCopayRate(value: unknown) {
  const normalized = normalizeWelfareStatus(value);
  return WELFARE_STATUS_OPTIONS.find((option) => option.value === normalized)?.copayRate ?? 0.16;
}

/** 身份別切換紀錄：一筆代表「從 effectiveFrom 這天起算，身份別變成 status」。 */
export type WelfareStatusChange = {
  id: string;
  status: WelfareStatus;
  effectiveFrom: string; // 'YYYY-MM-DD'
  note: string;
  recordedAt: string;
};

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Date → 'YYYY-MM-DD'，固定用 UTC 欄位，不受執行機器時區影響（DB 的 @db.Date 本來就是 UTC 午夜）。 */
export function dateToDayKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate()
  ).padStart(2, '0')}`;
}

export function normalizeWelfareStatusHistory(value: unknown): WelfareStatusChange[] {
  if (!Array.isArray(value)) return [];
  const rows: WelfareStatusChange[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== 'string' || typeof row.effectiveFrom !== 'string' || !DAY_KEY_RE.test(row.effectiveFrom)) {
      continue;
    }
    if (!WELFARE_STATUS_VALUES.has(row.status as WelfareStatus)) continue;
    rows.push({
      id: row.id,
      status: row.status as WelfareStatus,
      effectiveFrom: row.effectiveFrom,
      note: typeof row.note === 'string' ? row.note : '',
      recordedAt: typeof row.recordedAt === 'string' ? row.recordedAt : '',
    });
  }
  return rows.sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
}

/**
 * dayKey 當天適用的身份別：history 裡找生效日 <= dayKey 的最後一筆；
 * 沒有任何一筆生效日 <= dayKey（含完全沒有紀錄）時，用 legacyStatus（欄位目前值）當作一直適用。
 */
export function resolveWelfareStatusAsOf(
  legacyStatus: unknown,
  history: WelfareStatusChange[] | null | undefined,
  dayKey: string
) {
  const applicable = (history ?? []).filter((row) => row.effectiveFrom <= dayKey);
  const latest = applicable.at(-1);
  return normalizeWelfareStatus(latest ? latest.status : legacyStatus);
}

export function calculateTransportCopay(value: unknown, unitFee = BD03_TRANSPORT_UNIT_FEE) {
  return Math.floor(unitFee * getWelfareCopayRate(value));
}

export function calculateBd03Usage(tripCount: number, unitFee = BD03_TRANSPORT_UNIT_FEE) {
  return tripCount * unitFee;
}

function normalizeTripCount(tripCount: number) {
  return Math.max(0, Math.floor(tripCount));
}

export function getBd03SubsidizedTripLimit(
  bd03Quota: number | null,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  if (bd03Quota === null) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor(bd03Quota / unitFee));
}

export function calculateBd03UsableQuota(
  bd03Quota: number | null,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  if (bd03Quota === null) return null;
  return getBd03SubsidizedTripLimit(bd03Quota, unitFee) * unitFee;
}

export function calculateBd03QuotaUsage(
  bd03Quota: number | null,
  tripCount: number,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  const usableQuota = calculateBd03UsableQuota(bd03Quota, unitFee);
  if (usableQuota === null) return 0;
  return Math.min(normalizeTripCount(tripCount) * unitFee, usableQuota);
}

export function calculateBd03RemainingQuota(
  bd03Quota: number | null,
  tripCount: number,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  const usableQuota = calculateBd03UsableQuota(bd03Quota, unitFee);
  if (usableQuota === null) return null;
  return Math.max(0, usableQuota - calculateBd03QuotaUsage(bd03Quota, tripCount, unitFee));
}

export function isBd03OverQuota(
  bd03Quota: number | null,
  tripCount: number,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  if (bd03Quota === null) return false;
  return normalizeTripCount(tripCount) > getBd03SubsidizedTripLimit(bd03Quota, unitFee);
}

export function calculateBd03FullFareTripCount(
  bd03Quota: number | null,
  tripCount: number,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  const safeTripCount = normalizeTripCount(tripCount);
  if (bd03Quota === null) return 0;
  return Math.max(0, safeTripCount - getBd03SubsidizedTripLimit(bd03Quota, unitFee));
}

export function calculateBd03FullFareAmount(
  bd03Quota: number | null,
  tripCount: number,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  return calculateBd03FullFareTripCount(bd03Quota, tripCount, unitFee) * unitFee;
}

export function isBd03TripWithinQuota(
  previousTripCount: number,
  bd03Quota: number | null,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  return normalizeTripCount(previousTripCount) < getBd03SubsidizedTripLimit(bd03Quota, unitFee);
}

export function calculateTransportChargeForTrip(
  welfareStatus: unknown,
  bd03Quota: number | null,
  previousTripCount: number,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  return isBd03TripWithinQuota(previousTripCount, bd03Quota, unitFee)
    ? calculateTransportCopay(welfareStatus, unitFee)
    : unitFee;
}

export function calculateTransportChargeTotal(
  welfareStatus: unknown,
  bd03Quota: number | null,
  tripCount: number,
  baseTripCount = 0,
  unitFee = BD03_TRANSPORT_UNIT_FEE
) {
  const safeTripCount = normalizeTripCount(tripCount);
  const safeBaseTripCount = normalizeTripCount(baseTripCount);
  const subsidizedTripLimit = getBd03SubsidizedTripLimit(bd03Quota, unitFee);
  const subsidizedTrips =
    bd03Quota === null
      ? safeTripCount
      : Math.min(safeTripCount, Math.max(0, subsidizedTripLimit - safeBaseTripCount));
  const fullChargeTrips = safeTripCount - subsidizedTrips;
  return (
    subsidizedTrips * calculateTransportCopay(welfareStatus, unitFee) +
    fullChargeTrips * unitFee
  );
}

export type TransportDirection = 'pickup' | 'dropoff';

/** 單一趟的自付額與帳務說明；previousTripCount 是本月在這一趟之前已搭的長者趟數。 */
export function buildTransportChargeLine(input: {
  dateText: string;
  elderName: string;
  direction: TransportDirection;
  marker: string;
  welfareStatus: unknown;
  quota: number | null;
  previousTripCount: number;
}) {
  const { welfareStatus, quota, previousTripCount } = input;
  const amount = calculateTransportChargeForTrip(welfareStatus, quota, previousTripCount, BD03_TRANSPORT_UNIT_FEE);
  const tripCountAfter = previousTripCount + 1;
  const usedAfter = calculateBd03QuotaUsage(quota, tripCountAfter, BD03_TRANSPORT_UNIT_FEE);
  const remaining = calculateBd03RemainingQuota(quota, tripCountAfter, BD03_TRANSPORT_UNIT_FEE);
  const quotaText =
    remaining === null
      ? 'BD03額度未設定'
      : `BD03剩餘 ${formatCurrency(remaining)}${remaining < 0 ? '（BD03額度不足）' : ''}`;
  const chargeText =
    amount === BD03_TRANSPORT_UNIT_FEE
      ? `超過BD03可補助趟數，收全額 ${formatCurrency(BD03_TRANSPORT_UNIT_FEE)}`
      : `BD03 ${formatCurrency(BD03_TRANSPORT_UNIT_FEE)} × ${getWelfareStatusLabel(welfareStatus)} ${Math.round(
          getWelfareCopayRate(welfareStatus) * 100
        )}% = ${formatCurrency(calculateTransportCopay(welfareStatus, BD03_TRANSPORT_UNIT_FEE))}`;
  const label = input.direction === 'pickup' ? '去程' : '回程';
  return {
    amount,
    description: `${input.dateText} ${input.elderName} ${label}交通自付額：${chargeText}；本月已扣 ${formatCurrency(usedAfter)}，${quotaText} ${input.marker}`,
  };
}

/**
 * 補登或取消較早日期的車趟後，同月較晚的車趟要依新的先後順序重算自付額
 * （同日去程排在回程前）。tripsBefore 是這些車趟之前本月已搭的趟數。
 */
export function recalcLaterTransportCharges(input: {
  elderName: string;
  welfareStatus: unknown;
  /** 選填：身份別切換紀錄，每一趟依它自己的日期找當天適用的身份別；不給就跟以前一樣全部用 welfareStatus。 */
  welfareStatusHistory?: WelfareStatusChange[] | null;
  quota: number | null;
  tripsBefore: number;
  trips: { date: string; direction: TransportDirection }[];
  markerFor: (direction: TransportDirection) => string;
}) {
  const ordered = [...input.trips].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.direction === b.direction ? 0 : a.direction === 'pickup' ? -1 : 1)
  );
  return ordered.map((trip, index) => ({
    date: trip.date,
    direction: trip.direction,
    ...buildTransportChargeLine({
      dateText: trip.date,
      elderName: input.elderName,
      direction: trip.direction,
      marker: input.markerFor(trip.direction),
      welfareStatus: resolveWelfareStatusAsOf(input.welfareStatus, input.welfareStatusHistory, trip.date),
      quota: input.quota,
      previousTripCount: input.tripsBefore + index,
    }),
  }));
}

/**
 * 月結報表用：一個月的每一趟各自依當天的身份別算自付額再加總，
 * 不是「總趟數 × 單一身份別」— 同月中間切換身份別時兩種算法會不一樣。
 */
export function calculateTransportChargeTotalByTrip(input: {
  welfareStatus: unknown;
  welfareStatusHistory?: WelfareStatusChange[] | null;
  quota: number | null;
  tripDates: string[];
  baseTripCount?: number;
  unitFee?: number;
}) {
  const unitFee = input.unitFee ?? BD03_TRANSPORT_UNIT_FEE;
  const baseTripCount = input.baseTripCount ?? 0;
  const ordered = [...input.tripDates].sort();
  return ordered.reduce((total, dateText, index) => {
    const status = resolveWelfareStatusAsOf(input.welfareStatus, input.welfareStatusHistory, dateText);
    return total + calculateTransportChargeForTrip(status, input.quota, baseTripCount + index, unitFee);
  }, 0);
}

export function formatCurrency(value: number) {
  return `$${Math.round(value).toLocaleString()}`;
}
