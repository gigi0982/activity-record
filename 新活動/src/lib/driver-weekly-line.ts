import type { DriverTrip } from '@prisma/client';
import { QUICK_AUTO_DRIVER_NOTE } from './quick-registration';

type TripWithElder = DriverTrip & {
  elder?: { name: string } | null;
};

export type DriverSalaryRates = {
  perTrip: number;   // 每趟費率（例如 90）
  minDaily: number;  // 每日保底（例如 1800）
};

export type DriverWeeklyDaySummary = {
  date: string;
  weekdayLabel: string;
  fee: number;
  tripCount: number;
  calcNote?: string; // 計算說明（例如「15趟×$90，套用保底」）
};

export type DriverWeeklyTripDetail = {
  id: string;
  date: string;
  weekdayLabel: string;
  elderName: string | null;
  directionLabel: string;
  fee: number;
  notes: string | null;
};

type DriverWeeklyDetailDayGroup = {
  date: string;
  weekdayLabel: string;
  fee: number;
  tripCount: number;
  calcNote?: string;
  details: DriverWeeklyTripDetail[];
};

// 週薪週期是上週六到本週五：週末車趟併入下一張週五發送的薪資單。
const PAY_DAY_LABELS = ['週六', '週日', '週一', '週二', '週三', '週四', '週五'] as const;
const PAY_LEAD_DAYS = 2;
const MAX_TRIPS_PER_DAY_CARD = 10;

function shiftDays(date: Date, days: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

const isoDay = (date: Date) => date.toISOString().split('T')[0];

/** weekStart（週一）那張薪資單的第一天：上週六。 */
export function driverPayPeriodStart(weekStart: Date) {
  return shiftDays(weekStart, -PAY_LEAD_DAYS);
}

/** date 所屬週薪週期的週一；週六、日算下一週。 */
export function driverPayWeekStart(date: Date) {
  const shifted = shiftDays(date, PAY_LEAD_DAYS);
  return shiftDays(shifted, -((shifted.getUTCDay() + 6) % 7));
}

/** 薪資單涵蓋期間。stored 是薪資單當時存下的各日：含週末之前的單從週一起算。 */
export function driverPeriodLabel(weekStart: Date, weekEnd: Date, stored?: { date: string }[]) {
  const start = stored ? (stored[0]?.date ?? isoDay(weekStart)) : isoDay(driverPayPeriodStart(weekStart));
  return `${start} ～ ${isoDay(weekEnd)}`;
}

export function getPublicAppUrl() {
  const candidates = [
    process.env.PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : null,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
    'https://new-activity-nine.vercel.app',
  ];

  const found = candidates.find((value) => typeof value === 'string' && value.trim());
  if (!found) throw new Error('PUBLIC_APP_URL is not set');
  return found.replace(/\/$/, '');
}

/** 站點費率 → 保底薪資設定；每趟與保底都要大於 0 才啟用。 */
export function getDriverSalaryRates(feeRates: unknown): DriverSalaryRates | undefined {
  const rates = (feeRates ?? {}) as Record<string, number>;
  return rates.driverFee > 0 && rates.driverMinDaily > 0
    ? { perTrip: rates.driverFee, minDaily: rates.driverMinDaily }
    : undefined;
}

/** 單日薪資：啟用保底時取「趟數×每趟」與保底較高者（保底每日只計一次），否則加總各趟薪資。週薪單與帳務共用。 */
export function calculateDriverDailyFee(trips: { fee: unknown }[], rates?: DriverSalaryRates) {
  if (trips.length === 0) return { fee: 0, calcNote: undefined };
  if (rates && rates.perTrip > 0 && rates.minDaily > 0) {
    const tripFee = trips.length * rates.perTrip;
    return {
      fee: Math.max(rates.minDaily, tripFee),
      calcNote:
        tripFee < rates.minDaily
          ? `${trips.length}趟×$${rates.perTrip}=$${tripFee}，套用保底$${rates.minDaily}`
          : `${trips.length}趟×$${rates.perTrip}`,
    };
  }
  return { fee: trips.reduce((sum, trip) => sum + (trip.fee ? Number(trip.fee) : 0), 0), calcNote: undefined };
}

export function buildDriverWeeklySummary(
  weekStart: Date,
  trips: TripWithElder[],
  rates?: DriverSalaryRates
): { days: DriverWeeklyDaySummary[]; details: DriverWeeklyTripDetail[]; totalFee: number } {
  const days = PAY_DAY_LABELS.map((weekdayLabel, index) => {
    const key = isoDay(shiftDays(weekStart, index - PAY_LEAD_DAYS));
    const dayTrips = trips.filter((trip) => trip.date.toISOString().split('T')[0] === key);

    const { fee, calcNote } = calculateDriverDailyFee(dayTrips, rates);

    return { date: key, weekdayLabel, fee, tripCount: dayTrips.length, calcNote };
  });

  const details = trips
    .map((trip) => {
      const date = trip.date.toISOString().split('T')[0];
      const dayIndex = days.findIndex((day) => day.date === date);
      return {
        id: trip.id,
        date,
        weekdayLabel: dayIndex >= 0 ? PAY_DAY_LABELS[dayIndex] : date,
        elderName: trip.elder?.name || null,
        directionLabel: trip.direction === 'pickup' ? '去程' : '回程',
        fee: trip.fee ? Number(trip.fee) : 0,
        notes: getDriverFacingTripNote(trip.notes),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.directionLabel.localeCompare(b.directionLabel));

  return {
    days,
    details,
    totalFee: days.reduce((sum, day) => sum + day.fee, 0),
  };
}

export function buildDriverWeeklySummaryFlex(payload: {
  recipientName?: string | null;
  siteName?: string | null;
  weekLabel: string;
  totalFee: number;
  days: DriverWeeklyDaySummary[];
  ackUrl: string;
  detailUrl: string;
  rates?: DriverSalaryRates;
}) {
  const activeDays = payload.days.filter((day) => day.tripCount > 0);
  const totalTripCount = payload.days.reduce((sum, day) => sum + day.tripCount, 0);

  return {
    type: 'flex',
    altText: `司機週薪通知 ${payload.weekLabel}，合計 ${money(payload.totalFee)}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '18px',
        backgroundColor: '#111827',
        contents: [
          { type: 'text', text: payload.siteName || '據點', size: 'xs', color: '#fed7aa' },
          { type: 'text', text: '週薪摘要', weight: 'bold', size: 'xl', color: '#ffffff', margin: 'sm' },
          { type: 'text', text: payload.weekLabel, size: 'sm', color: '#d1d5db', margin: 'xs' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        contents: [
          {
            type: 'box',
            layout: 'horizontal',
            spacing: 'sm',
            contents: [
              buildSummaryMetricBox('總薪資', money(payload.totalFee), '#fff7ed', '#ea580c'),
              buildSummaryMetricBox('總趟數', `${totalTripCount} 趟`, '#f9fafb', '#111827'),
            ],
          },
          activeDays.length > 0
            ? {
                type: 'box',
                layout: 'vertical',
                spacing: 'sm',
                contents: activeDays.map((day) => buildWeeklyDaySummaryCard(day)),
              }
            : {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#f9fafb',
                cornerRadius: '10px',
                paddingAll: '12px',
                contents: [{ type: 'text', text: '本週沒有接送紀錄', size: 'sm', color: '#6b7280', align: 'center' }],
              },
          {
            type: 'text',
            text: '如需逐筆核對，請點選下方「明細查詢 & 確認」。',
            wrap: true,
            size: 'xs',
            color: '#6b7280',
          },
        ].filter(Boolean),
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: '#ea580c',
            action: { type: 'uri', label: '確認收悉', uri: payload.ackUrl },
          },
          {
            type: 'button',
            style: 'secondary',
            action: { type: 'uri', label: '明細查詢 & 確認', uri: payload.detailUrl },
          },
        ],
      },
    },
  };
}

export function buildDriverWeeklyDetailMessages(payload: {
  weekLabel: string;
  totalFee: number;
  details: DriverWeeklyTripDetail[];
  days?: DriverWeeklyDaySummary[];
  rates?: DriverSalaryRates;
  confirmUrl: string;
  issueUrl: string;
  detailUrl?: string;
}) {
  const dayGroups = buildDriverDetailDayGroups(payload.details, payload.days);
  const totalTripCount = payload.days?.reduce((sum, day) => sum + day.tripCount, 0) ?? payload.details.length;
  const bubbles = [
    buildDriverDetailSummaryBubble({
      weekLabel: payload.weekLabel,
      totalFee: payload.totalFee,
      totalTripCount,
      confirmUrl: payload.confirmUrl,
      issueUrl: payload.issueUrl,
      detailUrl: payload.detailUrl,
      hasDetails: payload.details.length > 0,
    }),
    ...dayGroups.map((group) => buildDriverDetailDayBubble(group)),
  ];

  const contents = bubbles.length === 1 ? bubbles[0] : { type: 'carousel', contents: bubbles };
  return [
    {
      type: 'flex',
      altText: `週薪明細確認 ${payload.weekLabel}，${totalTripCount} 趟，合計 ${money(payload.totalFee)}`,
      contents,
    },
  ];
}

function buildDriverDetailDayGroups(
  details: DriverWeeklyTripDetail[],
  days: DriverWeeklyDaySummary[] | undefined
): DriverWeeklyDetailDayGroup[] {
  const dayLookup = new Map((days ?? []).map((day) => [day.date, day]));
  const groups = new Map<string, DriverWeeklyDetailDayGroup>();

  details.forEach((detail) => {
    const summary = dayLookup.get(detail.date);
    const existing = groups.get(detail.date);
    if (existing) {
      existing.details.push(detail);
      return;
    }

    groups.set(detail.date, {
      date: detail.date,
      weekdayLabel: summary?.weekdayLabel ?? detail.weekdayLabel,
      fee: summary?.fee ?? 0,
      tripCount: summary?.tripCount ?? 0,
      calcNote: summary?.calcNote,
      details: [detail],
    });
  });

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      fee: group.fee || group.details.reduce((sum, detail) => sum + detail.fee, 0),
      tripCount: group.tripCount || group.details.length,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function buildDriverDetailSummaryBubble(payload: {
  weekLabel: string;
  totalFee: number;
  totalTripCount: number;
  confirmUrl: string;
  issueUrl: string;
  detailUrl?: string;
  hasDetails: boolean;
}) {
  return {
    type: 'bubble',
    header: {
      type: 'box',
      layout: 'vertical',
      paddingAll: '16px',
      backgroundColor: '#111827',
      contents: [
        { type: 'text', text: '週薪摘要', weight: 'bold', size: 'xl', color: '#ffffff' },
        { type: 'text', text: payload.weekLabel, size: 'sm', color: '#d1d5db', margin: 'sm' },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'md',
      contents: [
        {
          type: 'box',
          layout: 'horizontal',
          spacing: 'sm',
          contents: [
            buildMetricBox('總趟數', `${payload.totalTripCount} 趟`),
            buildMetricBox('總薪資', money(payload.totalFee)),
          ],
        },
        {
          type: 'text',
          text: payload.hasDetails
            ? '請左右滑動查看每日接送卡片，核對每日薪資、趟數與長者名單。'
            : '本週目前沒有接送紀錄，請確認是否正確。',
          wrap: true,
          size: 'sm',
          color: '#4b5563',
        },
      ].filter(Boolean),
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: '#16a34a',
          action: { type: 'uri', label: '✅ 正確無誤', uri: payload.confirmUrl },
        },
        {
          type: 'button',
          style: 'secondary',
          action: { type: 'uri', label: '⚠️ 異常回報', uri: payload.issueUrl },
        },
        payload.detailUrl
          ? {
              type: 'button',
              style: 'link',
              action: { type: 'uri', label: '開啟網頁完整明細', uri: payload.detailUrl },
            }
          : null,
      ].filter(Boolean),
    },
  };
}

function buildDriverDetailDayBubble(group: DriverWeeklyDetailDayGroup) {
  const visibleDetails = group.details.slice(0, MAX_TRIPS_PER_DAY_CARD);
  const hiddenCount = group.details.length - visibleDetails.length;

  return {
    type: 'bubble',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#fff7ed',
      paddingAll: '16px',
      contents: [
        { type: 'text', text: `${group.weekdayLabel} ${group.date}`, weight: 'bold', size: 'lg', color: '#9a3412' },
        {
          type: 'box',
          layout: 'baseline',
          margin: 'sm',
          contents: [
            { type: 'text', text: `${group.tripCount} 趟`, size: 'sm', color: '#c2410c', flex: 2 },
            { type: 'text', text: money(group.fee), size: 'xl', weight: 'bold', color: '#ea580c', align: 'end', flex: 3 },
          ],
        },
      ].filter(Boolean),
    },
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        ...visibleDetails.map((detail, index) => buildTripRow(detail, index)),
        hiddenCount > 0
          ? {
              type: 'text',
              text: `另有 ${hiddenCount} 趟，請開啟網頁完整明細核對。`,
              size: 'xs',
              color: '#9ca3af',
              wrap: true,
              margin: 'sm',
            }
          : null,
      ].filter(Boolean),
    },
  };
}

function buildMetricBox(label: string, value: string) {
  return {
    type: 'box',
    layout: 'vertical',
    flex: 1,
    backgroundColor: '#f9fafb',
    cornerRadius: '10px',
    paddingAll: '10px',
    contents: [
      { type: 'text', text: label, size: 'xs', color: '#6b7280' },
      { type: 'text', text: value, size: 'lg', weight: 'bold', color: '#111827', margin: 'xs' },
    ],
  };
}

function buildSummaryMetricBox(label: string, value: string, backgroundColor: string, textColor: string) {
  return {
    type: 'box',
    layout: 'vertical',
    flex: 1,
    backgroundColor,
    cornerRadius: '12px',
    paddingAll: '12px',
    contents: [
      { type: 'text', text: label, size: 'xs', color: '#6b7280' },
      { type: 'text', text: value, size: 'lg', weight: 'bold', color: textColor, margin: 'xs' },
    ],
  };
}

function buildWeeklyDaySummaryCard(day: DriverWeeklyDaySummary) {
  return {
    type: 'box',
    layout: 'horizontal',
    backgroundColor: '#f9fafb',
    cornerRadius: '10px',
    paddingAll: '10px',
    contents: [
      {
        type: 'box',
        layout: 'vertical',
        flex: 2,
        contents: [
          { type: 'text', text: day.weekdayLabel, size: 'sm', weight: 'bold', color: '#111827' },
          { type: 'text', text: day.date, size: 'xxs', color: '#9ca3af', margin: 'xs' },
        ],
      },
      {
        type: 'box',
        layout: 'vertical',
        flex: 3,
        contents: [
          { type: 'text', text: money(day.fee), size: 'md', weight: 'bold', color: '#ea580c', align: 'end' },
          { type: 'text', text: `${day.tripCount} 趟`, size: 'xs', color: '#6b7280', align: 'end', margin: 'xs' },
        ],
      },
    ],
  };
}

function buildTripRow(detail: DriverWeeklyTripDetail, index: number) {
  const note = getDriverFacingTripNote(detail.notes);

  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'sm',
    contents: [
      {
        type: 'text',
        text: `${index + 1}.`,
        size: 'xs',
        color: '#9ca3af',
        flex: 0,
      },
      {
        type: 'box',
        layout: 'vertical',
        flex: 1,
        contents: [
          {
            type: 'text',
            text: `${detail.directionLabel}${detail.elderName ? `｜${detail.elderName}` : ''}`,
            size: 'sm',
            color: '#111827',
            weight: 'bold',
            wrap: true,
          },
          note
            ? { type: 'text', text: note, size: 'xxs', color: '#6b7280', margin: 'xs', wrap: true }
            : null,
        ].filter(Boolean),
      },
    ],
  };
}

export function getDriverFacingTripNote(note: string | null | undefined) {
  const trimmed = note?.trim();
  if (!trimmed || trimmed === QUICK_AUTO_DRIVER_NOTE) return null;
  return trimmed;
}

function money(value: number) {
  return `$${value.toLocaleString()}`;
}
