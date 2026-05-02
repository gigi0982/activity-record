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
  return Math.round(unitFee * getWelfareCopayRate(value));
}

export function calculateBd03Usage(tripCount: number, unitFee = BD03_TRANSPORT_UNIT_FEE) {
  return tripCount * unitFee;
}

export function formatCurrency(value: number) {
  return `$${Math.round(value).toLocaleString()}`;
}
