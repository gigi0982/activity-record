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
      welfareStatus: input.welfareStatus,
      quota: input.quota,
      previousTripCount: input.tripsBefore + index,
    }),
  }));
}

export function formatCurrency(value: number) {
  return `$${Math.round(value).toLocaleString()}`;
}
