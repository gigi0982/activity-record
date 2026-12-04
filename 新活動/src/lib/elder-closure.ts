import { formatDate, todayTW } from './utils';

export const ELDER_CLOSURE_REASON_OPTIONS = [
  '轉出日照',
  '轉出關懷據點',
  '無參與意願',
  '搬家',
  '其他',
] as const;

export function buildClosureReason(selected: string, other: string) {
  const normalizedSelected = selected.trim();
  const normalizedOther = other.trim();

  if (!normalizedSelected) return normalizedOther ? `其他：${normalizedOther}` : null;
  if (!ELDER_CLOSURE_REASON_OPTIONS.includes(normalizedSelected as (typeof ELDER_CLOSURE_REASON_OPTIONS)[number])) {
    throw new Error('結案原因格式錯誤');
  }
  if (normalizedSelected !== '其他') return normalizedSelected;
  if (!normalizedOther) throw new Error('結案原因選擇其他時，請補充內容');
  return `其他：${normalizedOther}`;
}

export function splitClosureReason(reason: string | null | undefined) {
  const normalized = String(reason || '').trim();
  if (!normalized) return { selected: '', other: '' };
  if (ELDER_CLOSURE_REASON_OPTIONS.includes(normalized as (typeof ELDER_CLOSURE_REASON_OPTIONS)[number])) {
    return { selected: normalized, other: '' };
  }
  if (normalized.startsWith('其他：')) {
    return { selected: '其他', other: normalized.slice(3) };
  }
  return { selected: '其他', other: normalized };
}

/** 把不再代表本次結案的紀錄併進個案備註以便追溯；沒有任何結案紀錄就原樣回傳。 */
export function archiveClosureRecord(
  notes: string | null,
  record: { closureDate: Date | null; closureReason: string | null; closureNotes: string | null }
) {
  const text = [
    record.closureDate && `結案日 ${formatDate(record.closureDate)}`,
    record.closureReason && `原因：${record.closureReason}`,
    record.closureNotes && `備註：${record.closureNotes}`,
  ]
    .filter(Boolean)
    .join('，');
  if (!text) return notes;
  return [notes, `返案前的結案紀錄：${text}`].filter(Boolean).join('\n\n');
}

export type ServicePeriod = {
  intakeDate: string | null;
  closureDate: string;
  closureReason: string | null;
  closureNotes: string | null;
};

/** elders.service_history：返案前已結束的服務期間，依結案日期排序。 */
export function normalizeServiceHistory(value: unknown): ServicePeriod[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((period): period is ServicePeriod => typeof period?.closureDate === 'string')
    .sort((a, b) => a.closureDate.localeCompare(b.closureDate));
}

type ClosureFields = {
  intakeDate: Date | null;
  closureDate: Date | null;
  closureReason: string | null;
  closureNotes: string | null;
};

/**
 * 儲存長者前呼叫：返案（結案日期清空，或新的收案日期晚於原結案日）時回傳要寫入的 serviceHistory，
 * 否則回傳 undefined。同一個收案日期只留最後一次結案（撤銷誤填後又重新結案）。
 */
export function archiveServicePeriod(
  before: ClosureFields & { serviceHistory?: unknown },
  next: { intakeDate: Date | null; closureDate: Date | null }
): ServicePeriod[] | undefined {
  if (!before.closureDate) return undefined;
  const closureDate = formatDate(before.closureDate);
  if (next.closureDate && !(next.intakeDate && formatDate(next.intakeDate) > closureDate)) return undefined;
  const intakeDate = before.intakeDate ? formatDate(before.intakeDate) : null;
  return normalizeServiceHistory(before.serviceHistory)
    .filter((period) => period.intakeDate !== intakeDate)
    .concat({ intakeDate, closureDate, closureReason: before.closureReason, closureNotes: before.closureNotes });
}

type ServicePeriodElder = { intakeDate: Date | null; closureDate: Date | null; createdAt: Date; serviceHistory: unknown };

/**
 * 在現行期間開始之前就結束的舊期間。現行收案日期沒有晚於某次結案日（含沒填收案日期），
 * 代表那次結案已撤銷，現行期間本來就涵蓋，不另外計算；日後補上返案日期才重新分開。
 */
export function pastServicePeriods(elder: Pick<ServicePeriodElder, 'intakeDate' | 'serviceHistory'>) {
  if (!elder.intakeDate) return [];
  const currentStart = formatDate(elder.intakeDate);
  return normalizeServiceHistory(elder.serviceHistory).filter((period) => period.closureDate < currentStart);
}

function servicePeriods(elder: ServicePeriodElder) {
  return [
    {
      intakeDate: elder.intakeDate ? formatDate(elder.intakeDate) : null,
      closureDate: elder.closureDate ? formatDate(elder.closureDate) : null,
    },
    ...pastServicePeriods(elder),
  ];
}

/**
 * 任一段服務期間是否與 [start, end]（YYYY-MM-DD，含頭尾）重疊。未填收案日期者以建檔日期代替。
 * 呼叫端須先排除已刪除（isActive=false 且無結案日期）的長者，他們沒有可判斷的離開日期。
 */
export function wasServedBetween(elder: ServicePeriodElder, start: string, end: string) {
  const createdOn = todayTW(elder.createdAt);
  return servicePeriods(elder).some(
    (period) => (period.intakeDate ?? createdOn) <= end && (!period.closureDate || period.closureDate >= start)
  );
}

const toDay = (value: string) => new Date(`${value}T00:00:00.000Z`);

/**
 * 年度清冊一人一列：現行資料的收案日期（結案清冊看結案日期）落在區間內就用現行資料，
 * 否則改列最近一段符合的返案前期間；都不符合回傳 null。
 */
export function rosterRowBetween<T extends ServicePeriodElder & ClosureFields & { isActive: boolean }>(
  elder: T,
  status: 'closed' | 'all',
  start: string,
  end: string
): T | null {
  const key = status === 'closed' ? 'closureDate' : 'intakeDate';
  const within = (value: string | null) => value !== null && value >= start && value <= end;
  const current = elder[key];
  if (within(current ? formatDate(current) : null) && (status === 'all' || !elder.isActive)) return elder;
  const past = pastServicePeriods(elder).filter((period) => within(period[key])).at(-1);
  if (!past) return null;
  return {
    ...elder,
    isActive: false,
    intakeDate: past.intakeDate ? toDay(past.intakeDate) : null,
    closureDate: toDay(past.closureDate),
    closureReason: past.closureReason,
    closureNotes: past.closureNotes,
  };
}

/**
 * 期間涵蓋率。分子與分母共用同一份服務名單，因此不會超過 100%。
 * 期內有出席紀錄者一定列入名單（例如收案日期晚於實際開始參加）。
 */
export function serviceCoverage(
  elders: Array<ServicePeriodElder & { id: string }>,
  start: string,
  end: string,
  attendedIds: Set<string>
) {
  const roster = elders.filter((elder) => attendedIds.has(elder.id) || wasServedBetween(elder, start, end));
  const covered = roster.filter((elder) => attendedIds.has(elder.id)).length;
  return { rosterCount: roster.length, rate: roster.length ? (covered / roster.length) * 100 : 0 };
}

/** 未填收案日期、因此當期名單只能用建檔日期推定的長者姓名。 */
export function namesMissingIntakeDate(elders: Array<ServicePeriodElder & { name: string }>, start: string) {
  return elders
    .filter((elder) =>
      servicePeriods(elder).some((period) => !period.intakeDate && (!period.closureDate || period.closureDate >= start))
    )
    .map((elder) => elder.name);
}
