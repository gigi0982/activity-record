import { getSiteConfig } from '@/config/sites';

export const QUICK_AUTO_CREATED_BY = '快速登記';
export const QUICK_AUTO_DRIVER_NOTE = '快速登記自動帶入';
export const AM_LABEL = '上午';
export const PM_LABEL = '下午';

export type QuickMarkerKind =
  | 'meal'
  | 'caregiverMeal'
  | 'selfAM'
  | 'selfPM'
  | 'pickup'
  | 'dropoff'
  | 'caregiverPickup'
  | 'caregiverDropoff';

export type QuickSlotStatus = 'regular' | 'unpaid' | 'pending';
// '' | 'selfPurchase' | 'other' | 一個 MealVendor id(廠商管理新增的長餐/外餐廠商)
// 'vendorA'/'vendorB' 仍為歷史資料相容值,新登記已改用廠商管理的 id。
export type QuickMealSource = string;

export type QuickMealSourceLabels = Record<string, string>;

export const QUICK_MEAL_SOURCE_LABELS: QuickMealSourceLabels = {
  vendorA: 'A便當',
  vendorB: 'B便當',
  selfPurchase: '據點自購',
  other: '其他',
};

export function getQuickMealSourceLabels(siteId?: string): QuickMealSourceLabels {
  const siteLabels = siteId ? getSiteConfig(siteId)?.mealSourceLabels : undefined;
  return {
    ...QUICK_MEAL_SOURCE_LABELS,
    ...(siteLabels ?? {}),
  };
}

export type QuickRegistrationElderInput = {
  id: string;
  name: string;
  isSelfFunded: boolean;
  isForeign: boolean;
  welfareStatus: string | null;
  bd03Quota?: number | string | null;
};

export type QuickRegistrationActivityInput = {
  id?: string;
  time: string | null;
  topic?: string | null;
  createdBy?: string | null;
  participants: { elderId: string; notes: string | null }[];
};

export type QuickActivitySyncCandidate = {
  id: string;
  createdBy?: string | null;
  leader?: string | null;
  coLeader?: string | null;
  recorder?: string | null;
  materials?: string | null;
  notes?: string | null;
  // 只需要知道有沒有照片；照片本身是 base64，不要為了判斷而整包撈出來。
  photoCount?: number;
  purposes?: string[];
};

export type QuickRegistrationDriverTripInput = {
  elderId: string | null;
  direction: string;
  notes: string | null;
};

export type QuickRegistrationFinanceRecordInput = {
  description: string | null;
  type?: 'income' | 'expense';
  category?: string;
  amount?: unknown;
  date?: Date | string;
};

export type QuickRegistrationRowDefaults = QuickRegistrationElderInput & {
  bd03Quota: number | null;
  baseBd03Used: number;
  defaultAmStatus: QuickSlotStatus | '';
  defaultPmStatus: QuickSlotStatus | '';
  defaultPickup: boolean;
  defaultDropoff: boolean;
  defaultCaregiverPickup: boolean;
  defaultCaregiverDropoff: boolean;
  defaultMeal: boolean;
  defaultCaregiverMeal: boolean;
  defaultSelfAM: boolean;
  defaultSelfPM: boolean;
  defaultElderMealSource: QuickMealSource;
  defaultCaregiverMealSource: QuickMealSource;
};

export type BuildQuickRegistrationRowsOptions = {
  elders: QuickRegistrationElderInput[];
  activities: QuickRegistrationActivityInput[];
  driverTrips: QuickRegistrationDriverTripInput[];
  autoFinanceRecords: QuickRegistrationFinanceRecordInput[];
  baseBd03UsedByElderId?: Map<string, number>;
};

export type QuickTransportTripInput = {
  amStatus: QuickSlotStatus | '' | undefined;
  pmStatus: QuickSlotStatus | '' | undefined;
  pickup: boolean;
  dropoff: boolean;
  caregiverPickup: boolean;
  caregiverDropoff: boolean;
};

export type QuickTransportTripSelection = {
  pickup: boolean;
  dropoff: boolean;
  caregiverPickup: boolean;
  caregiverDropoff: boolean;
};

const QUICK_PARTICIPANT_STATUS_PATTERN = /\[quickStatus:(regular|unpaid|pending)\]/g;
const QUICK_MEAL_SOURCE_PATTERN = /\[mealSource:([^\]]+)\]/g;
const QUICK_MARKER_PATTERN = /\s*\[(?:quick:[^\]]+|mealSource:[^\]]+|quickStatus:[^\]]+)\]/g;

export function quickMarker(elderId: string, kind: QuickMarkerKind) {
  return `[quick:${elderId}:${kind}]`;
}

export function formatQuickMealSourceMarker(source: QuickMealSource) {
  return source ? `[mealSource:${source}]` : '';
}

export function parseQuickMealSource(description: string | null | undefined): QuickMealSource {
  const match = description?.match(/\[mealSource:([^\]]+)\]/);
  return match ? match[1] : '';
}

// label 由呼叫端解析(可能是廠商管理的廠商名稱,或據點自購/其他等固定選項)。
export function formatQuickMealSourceText(source: QuickMealSource, label: string) {
  if (!source) return '';
  return `餐點來源：${label}`;
}

export function withQuickMealSource(description: string, source: QuickMealSource, label: string) {
  const cleaned = description.replace(QUICK_MEAL_SOURCE_PATTERN, '').trim();
  if (!source) return cleaned;
  return `${cleaned} ${formatQuickMealSourceText(source, label)} ${formatQuickMealSourceMarker(source)}`;
}

export function hasQuickMarker(
  description: string | null | undefined,
  elderId: string,
  kind: QuickMarkerKind
) {
  return description?.includes(quickMarker(elderId, kind)) ?? false;
}

export function stripQuickSystemMarkers(text: string | null | undefined) {
  return text?.replace(QUICK_MARKER_PATTERN, '').trim() || null;
}

export function isQuickElderTransportTrip(
  notes: string | null | undefined,
  elderId: string,
  direction: 'pickup' | 'dropoff'
) {
  const kind = direction === 'pickup' ? 'pickup' : 'dropoff';
  return (
    hasQuickMarker(notes, elderId, kind) ||
    (!notes?.includes('[quick:') && !notes?.includes('外傭'))
  );
}

export function hasQuickBillableAttendance({ amStatus, pmStatus }: Pick<QuickTransportTripInput, 'amStatus' | 'pmStatus'>) {
  return amStatus === 'regular' || pmStatus === 'regular';
}

export function shouldCreateQuickTransportTrips({
  amStatus,
  pmStatus,
  pickup,
  dropoff,
  caregiverPickup,
  caregiverDropoff,
}: QuickTransportTripInput): QuickTransportTripSelection {
  const billableTransport = hasQuickBillableAttendance({ amStatus, pmStatus });
  return {
    pickup: billableTransport && pickup,
    dropoff: billableTransport && dropoff,
    caregiverPickup: billableTransport && caregiverPickup,
    caregiverDropoff: billableTransport && caregiverDropoff,
  };
}

export function countQuickBillableTransportTrips(selection: QuickTransportTripSelection) {
  return [selection.pickup, selection.dropoff, selection.caregiverPickup, selection.caregiverDropoff].filter(Boolean)
    .length;
}

export function buildQuickSlotStatusMap(
  activities: QuickRegistrationActivityInput[],
  time: string
) {
  const statuses = new Map<string, QuickSlotStatus>();
  for (const activity of activities) {
    if (activity.time !== time) continue;
    const isLegacyQuickActivity = activity.createdBy === QUICK_AUTO_CREATED_BY;
    for (const participant of activity.participants) {
      const status = getQuickParticipantStatus(participant.notes);
      if (status) {
        statuses.set(participant.elderId, status);
        continue;
      }
      if (isLegacyQuickActivity) {
        statuses.set(participant.elderId, 'regular');
      }
    }
  }
  return statuses;
}

// 實到(regular)與欠卡(unpaid)都代表當日有報到；pending 為待確認/未報到,不算出席。
export function getCheckedInElderIds(
  activities: QuickRegistrationActivityInput[],
  time: string
) {
  return [...buildQuickSlotStatusMap(activities, time)]
    .filter(([, status]) => status === 'regular' || status === 'unpaid')
    .map(([elderId]) => elderId);
}

function isQuickAutoCreatedActivity(activity: { createdBy?: string | null }) {
  return activity.createdBy === QUICK_AUTO_CREATED_BY;
}

function isSafeQuickActivityDuplicate(activity: QuickActivitySyncCandidate) {
  return (
    isQuickAutoCreatedActivity(activity) &&
    !activity.leader &&
    !activity.coLeader &&
    !activity.recorder &&
    !activity.materials &&
    !activity.notes &&
    (activity.photoCount ?? 0) === 0 &&
    (activity.purposes?.length ?? 0) === 0
  );
}

export function resolveQuickActivitySyncTarget(activities: QuickActivitySyncCandidate[]) {
  const quickActivities = activities.filter(isQuickAutoCreatedActivity);
  const existingActivity = quickActivities[0] ?? null;
  const duplicateActivities = quickActivities.slice(1);

  return {
    existingActivity,
    duplicateIds: duplicateActivities.map((activity) => activity.id),
    safeDuplicateIds: duplicateActivities
      .filter((activity) => isSafeQuickActivityDuplicate(activity))
      .map((activity) => activity.id),
  };
}

export function buildQuickTransportSelectionSets(
  driverTrips: QuickRegistrationDriverTripInput[]
) {
  const pickupElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'pickup' &&
          trip.elderId &&
          (hasQuickMarker(trip.notes, trip.elderId, 'pickup') ||
            (!trip.notes?.includes('[quick:') && !trip.notes?.includes('外傭')))
      )
      .map((trip) => trip.elderId as string)
  );
  const dropoffElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'dropoff' &&
          trip.elderId &&
          (hasQuickMarker(trip.notes, trip.elderId, 'dropoff') ||
            (!trip.notes?.includes('[quick:') && !trip.notes?.includes('外傭')))
      )
      .map((trip) => trip.elderId as string)
  );
  const caregiverPickupElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'pickup' &&
          trip.elderId &&
          hasQuickMarker(trip.notes, trip.elderId, 'caregiverPickup')
      )
      .map((trip) => trip.elderId as string)
  );
  const caregiverDropoffElders = new Set(
    driverTrips
      .filter(
        (trip) =>
          trip.direction === 'dropoff' &&
          trip.elderId &&
          hasQuickMarker(trip.notes, trip.elderId, 'caregiverDropoff')
      )
      .map((trip) => trip.elderId as string)
  );

  return {
    pickupElders,
    dropoffElders,
    caregiverPickupElders,
    caregiverDropoffElders,
  };
}

export function buildQuickRegistrationRows({
  elders,
  activities,
  driverTrips,
  autoFinanceRecords,
  baseBd03UsedByElderId = new Map(),
}: BuildQuickRegistrationRowsOptions): QuickRegistrationRowDefaults[] {
  const amStatuses = buildQuickSlotStatusMap(activities, AM_LABEL);
  const pmStatuses = buildQuickSlotStatusMap(activities, PM_LABEL);
  const { pickupElders, dropoffElders, caregiverPickupElders, caregiverDropoffElders } =
    buildQuickTransportSelectionSets(driverTrips);

  const elderMealSourceByElderId = new Map<string, QuickMealSource>();
  const caregiverMealSourceByElderId = new Map<string, QuickMealSource>();
  for (const elder of elders) {
    const elderMealRecord = autoFinanceRecords.find((record) =>
      hasQuickMarker(record.description, elder.id, 'meal')
    );
    const caregiverMealRecord = autoFinanceRecords.find((record) =>
      hasQuickMarker(record.description, elder.id, 'caregiverMeal')
    );
    elderMealSourceByElderId.set(elder.id, parseQuickMealSource(elderMealRecord?.description));
    caregiverMealSourceByElderId.set(
      elder.id,
      parseQuickMealSource(caregiverMealRecord?.description)
    );
  }

  return elders.map((elder) => ({
    id: elder.id,
    name: elder.name,
    isSelfFunded: elder.isSelfFunded,
    isForeign: elder.isForeign,
    welfareStatus: elder.welfareStatus,
    bd03Quota: elder.bd03Quota === null || elder.bd03Quota === undefined ? null : Number(elder.bd03Quota),
    baseBd03Used: baseBd03UsedByElderId.get(elder.id) ?? 0,
    defaultAmStatus: amStatuses.get(elder.id) ?? '',
    defaultPmStatus: pmStatuses.get(elder.id) ?? '',
    defaultPickup: pickupElders.has(elder.id),
    defaultDropoff: dropoffElders.has(elder.id),
    defaultCaregiverPickup: caregiverPickupElders.has(elder.id),
    defaultCaregiverDropoff: caregiverDropoffElders.has(elder.id),
    defaultMeal: autoFinanceRecords.some((record) => hasQuickMarker(record.description, elder.id, 'meal')),
    defaultCaregiverMeal: autoFinanceRecords.some((record) =>
      hasQuickMarker(record.description, elder.id, 'caregiverMeal')
    ),
    defaultSelfAM: autoFinanceRecords.some((record) => hasQuickMarker(record.description, elder.id, 'selfAM')),
    defaultSelfPM: autoFinanceRecords.some((record) => hasQuickMarker(record.description, elder.id, 'selfPM')),
    defaultElderMealSource: elderMealSourceByElderId.get(elder.id) ?? '',
    defaultCaregiverMealSource: caregiverMealSourceByElderId.get(elder.id) ?? '',
  }));
}

export function quickParticipantStatusMarker(status: QuickSlotStatus) {
  return `[quickStatus:${status}]`;
}

export function getQuickParticipantStatus(notes: string | null | undefined): QuickSlotStatus | null {
  const match = notes?.match(/\[quickStatus:(regular|unpaid|pending)\]/);
  return match ? (match[1] as QuickSlotStatus) : null;
}

export function withQuickParticipantStatus(
  notes: string | null | undefined,
  status: QuickSlotStatus
) {
  const cleaned = (notes || '').replace(QUICK_PARTICIPANT_STATUS_PATTERN, '').trim();
  return `${cleaned ? `${cleaned} ` : ''}${quickParticipantStatusMarker(status)}`;
}

export function parseExpenseLunchCount(description: string | null | undefined) {
  const text = description ?? '';
  const match = text.match(/(\d+)\s*(?:份|個|顆|盒|便當)/);
  return match ? Number(match[1]) : 0;
}

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesLunchSourceLabel(text: string, labels: string[]) {
  return labels.some((label) => new RegExp(escapeRegex(label), 'i').test(text));
}

// mealSourceLabels 需包含目前所有可能的來源(廠商管理的廠商 id→名稱、以及固定的
// selfPurchase/other),用來比對沒有標記(marker)的舊式手動輸入文字。
export function inferLunchExpenseSource(
  description: string | null | undefined,
  mealSourceLabels: QuickMealSourceLabels = QUICK_MEAL_SOURCE_LABELS
): Exclude<QuickMealSource, ''> | null {
  const text = description ?? '';
  const markedSource = parseQuickMealSource(text);
  if (markedSource && markedSource !== 'selfPurchase') return markedSource;

  for (const [source, label] of Object.entries(mealSourceLabels)) {
    if (source === 'selfPurchase' || source === 'other' || !label) continue;
    if (matchesLunchSourceLabel(text, [label])) return source;
  }
  if (/\bA\b|Ａ|廠商A|店家A|A便當|a便當/i.test(text)) return 'vendorA';
  if (/\bB\b|Ｂ|廠商B|店家B|B便當|b便當/i.test(text)) return 'vendorB';
  if (/餐點來源：其他|其他便當|其他餐點/.test(text)) return 'other';
  return null;
}

export type LunchReconciliationRecord = {
  id: string;
  type: 'income' | 'expense';
  category: string;
  amount: unknown;
  date: Date | string;
  description: string | null;
};

export type LunchReconciliationRow = {
  date: string;
  source: Exclude<QuickMealSource, ''>;
  sourceLabel: string;
  quickCount: number;
  expenseCount: number;
  expenseAmount: number;
  status: 'matched' | 'mismatch' | 'selfPurchase' | 'missingPettyCash';
  message: string;
};

// mealSourceLabels 應為呼叫端合併好的完整對照表(含歷史 vendorA/vendorB、固定的
// selfPurchase/other,以及廠商管理目前+歷史廠商 id→名稱),否則新廠商會顯示空白名稱。
export function buildLunchReconciliation(
  records: LunchReconciliationRecord[],
  mealSourceLabels: QuickMealSourceLabels = QUICK_MEAL_SOURCE_LABELS
): LunchReconciliationRow[] {
  const rowMap = new Map<string, LunchReconciliationRow>();

  function dateKey(date: Date | string) {
    return typeof date === 'string' ? date.slice(0, 10) : date.toISOString().slice(0, 10);
  }

  function getRow(date: string, source: Exclude<QuickMealSource, ''>) {
    const key = `${date}:${source}`;
    const existing = rowMap.get(key);
    if (existing) return existing;
    const row: LunchReconciliationRow = {
      date,
      source,
      sourceLabel: mealSourceLabels[source] ?? source,
      quickCount: 0,
      expenseCount: 0,
      expenseAmount: 0,
      status: 'matched',
      message: '',
    };
    rowMap.set(key, row);
    return row;
  }

  const selfPurchaseExpenseDates = new Set<string>();

  for (const record of records) {
    const date = dateKey(record.date);
    if (record.type === 'income' && (record.category === '餐費收入' || record.category === '外傭餐費收入')) {
      const source = parseQuickMealSource(record.description);
      if (source) getRow(date, source).quickCount += 1;
      continue;
    }

    if (record.type !== 'expense') continue;
    if (record.category === '便當餐費') {
      const source = inferLunchExpenseSource(record.description, mealSourceLabels);
      if (!source) continue;
      const row = getRow(date, source);
      row.expenseCount += parseExpenseLunchCount(record.description);
      row.expenseAmount += Math.round(Number(record.amount || 0));
    } else if (record.category === '零用金' || record.category === '材料' || record.category === '雜支') {
      selfPurchaseExpenseDates.add(date);
    }
  }

  const rows = [...rowMap.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.sourceLabel.localeCompare(b.sourceLabel, 'zh-Hant')
  );

  for (const row of rows) {
    if (row.source === 'selfPurchase') {
      row.status = selfPurchaseExpenseDates.has(row.date) ? 'selfPurchase' : 'missingPettyCash';
      row.message = selfPurchaseExpenseDates.has(row.date)
        ? '據點自購：不用登記便當店支出，已看到零用金／材料／雜支紀錄可核對。'
        : '據點自購：不用登記便當店支出，但建議補登零用金／材料／雜支作為採購支出。';
    } else if (row.quickCount === row.expenseCount) {
      row.status = 'matched';
      row.message = '快速登記份數與便當餐費支出份數相符。';
    } else {
      row.status = 'mismatch';
      row.message = `快速登記 ${row.quickCount} 份，支出登記 ${row.expenseCount} 份，請檢查便當餐費備註份數。`;
    }
  }

  return rows;
}

export function resolveQuickSlotStatuses(
  submitted: Map<string, QuickSlotStatus>,
  existing: Map<string, QuickSlotStatus>,
  preserveExistingWhenSubmittedEmpty: boolean
) {
  if (submitted.size > 0 || !preserveExistingWhenSubmittedEmpty) return submitted;
  return new Map(existing);
}

export function resolveQuickSelectedIds(
  submitted: Set<string>,
  existing: Set<string>,
  preserveExistingWhenSubmittedEmpty: boolean
) {
  if (submitted.size > 0 || !preserveExistingWhenSubmittedEmpty) return submitted;
  return new Set(existing);
}
