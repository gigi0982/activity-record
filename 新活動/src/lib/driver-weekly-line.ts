import type { DriverTrip } from '@prisma/client';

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

const WEEKDAY_LABELS = ['週一', '週二', '週三', '週四', '週五'] as const;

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

export function buildDriverWeeklySummary(
  weekStart: Date,
  trips: TripWithElder[],
  rates?: DriverSalaryRates
): { days: DriverWeeklyDaySummary[]; details: DriverWeeklyTripDetail[]; totalFee: number } {
  const useRates = rates && rates.perTrip > 0 && rates.minDaily > 0;

  const days = WEEKDAY_LABELS.map((weekdayLabel, index) => {
    const date = new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + index));
    const key = date.toISOString().split('T')[0];
    const dayTrips = trips.filter((trip) => trip.date.toISOString().split('T')[0] === key);

    let fee: number;
    let calcNote: string | undefined;

    if (useRates && dayTrips.length > 0) {
      const tripFee = dayTrips.length * rates.perTrip;
      fee = Math.max(rates.minDaily, tripFee);
      if (tripFee < rates.minDaily) {
        calcNote = `${dayTrips.length}趟×$${rates.perTrip}=$${tripFee}，套用保底$${rates.minDaily}`;
      } else {
        calcNote = `${dayTrips.length}趟×$${rates.perTrip}`;
      }
    } else {
      fee = dayTrips.reduce((sum, trip) => sum + (trip.fee ? Number(trip.fee) : 0), 0);
    }

    return { date: key, weekdayLabel, fee, tripCount: dayTrips.length, calcNote };
  });

  const details = trips
    .map((trip) => {
      const date = trip.date.toISOString().split('T')[0];
      const dayIndex = days.findIndex((day) => day.date === date);
      return {
        id: trip.id,
        date,
        weekdayLabel: dayIndex >= 0 ? WEEKDAY_LABELS[dayIndex] : date,
        elderName: trip.elder?.name || null,
        directionLabel: trip.direction === 'pickup' ? '去程' : '回程',
        fee: trip.fee ? Number(trip.fee) : 0,
        notes: trip.notes || null,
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
  const rateNote =
    payload.rates && payload.rates.perTrip > 0 && payload.rates.minDaily > 0
      ? `費率：每趟 ${money(payload.rates.perTrip)}，每日保底 ${money(payload.rates.minDaily)}`
      : null;

  return {
    type: 'flex',
    altText: `司機週薪通知 ${payload.weekLabel}，合計 ${money(payload.totalFee)}`,
    contents: {
      type: 'bubble',
      hero: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        backgroundColor: '#f97316',
        contents: [
          { type: 'text', text: payload.siteName || '據點', size: 'sm', color: '#ffedd5' },
          { type: 'text', text: '本週司機薪資', weight: 'bold', size: 'xl', color: '#ffffff', margin: 'sm' },
          { type: 'text', text: payload.weekLabel, size: 'sm', color: '#ffedd5', margin: 'sm' },
          { type: 'text', text: money(payload.totalFee), weight: 'bold', size: 'xxl', color: '#ffffff', margin: 'md' },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          payload.recipientName
            ? { type: 'text', text: `司機：${payload.recipientName}`, size: 'sm', color: '#6b7280' }
            : null,
          rateNote
            ? {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#fff7ed',
                cornerRadius: '6px',
                paddingAll: '8px',
                margin: 'sm',
                contents: [
                  { type: 'text', text: rateNote, size: 'xs', color: '#c2410c', wrap: true },
                ],
              }
            : null,
          { type: 'separator', margin: 'sm' },
          ...payload.days.map((day) => ({
            type: 'box',
            layout: 'vertical',
            margin: 'sm',
            contents: [
              {
                type: 'box',
                layout: 'baseline',
                contents: [
                  { type: 'text', text: day.weekdayLabel, size: 'sm', color: '#111827', flex: 2, weight: 'bold' },
                  {
                    type: 'text',
                    text: day.tripCount === 0 ? '－' : `${money(day.fee)} / ${day.tripCount}趟`,
                    size: 'sm',
                    color: day.tripCount === 0 ? '#d1d5db' : '#f97316',
                    align: 'end',
                    flex: 4,
                    weight: day.tripCount > 0 ? 'bold' : 'regular',
                  },
                ],
              },
              day.calcNote
                ? {
                    type: 'text',
                    text: day.calcNote,
                    size: 'xxs',
                    color: '#9ca3af',
                    align: 'end',
                    margin: 'xs',
                  }
                : null,
            ].filter(Boolean),
          })),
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
}) {
  const rateNote =
    payload.rates && payload.rates.perTrip > 0 && payload.rates.minDaily > 0
      ? `費率：每趟 ${money(payload.rates.perTrip)}，每日保底 ${money(payload.rates.minDaily)}`
      : null;

  const lines = [`【週薪明細】`, `週別：${payload.weekLabel}`];
  if (rateNote) lines.push(rateNote);
  lines.push(`本週合計：${money(payload.totalFee)}`, '');

  if (payload.details.length === 0) {
    lines.push('本週目前沒有接送紀錄。');
  } else {
    let currentDate = '';
    payload.details.forEach((detail) => {
      if (detail.date !== currentDate) {
        currentDate = detail.date;
        const daySummary = payload.days?.find((d) => d.date === detail.date);
        if (daySummary) {
          const salaryLine = daySummary.calcNote
            ? `→ 日薪 ${money(daySummary.fee)}（${daySummary.calcNote}）`
            : `→ 日薪 ${money(daySummary.fee)}`;
          lines.push(`${detail.weekdayLabel} ${detail.date}  ${salaryLine}`);
        } else {
          lines.push(`${detail.weekdayLabel} ${detail.date}`);
        }
      }
      lines.push(
        `  ・${detail.directionLabel}${detail.elderName ? `｜${detail.elderName}` : ''}${
          detail.notes ? `（${detail.notes}）` : ''
        }`
      );
    });
  }

  return [
    { type: 'text', text: lines.join('\n').slice(0, 4900) },
    {
      type: 'flex',
      altText: `週薪明細確認 ${payload.weekLabel}`,
      contents: {
        type: 'bubble',
        body: {
          type: 'box',
          layout: 'vertical',
          spacing: 'md',
          contents: [
            { type: 'text', text: '週薪明細確認', weight: 'bold', size: 'xl', color: '#111827' },
            { type: 'text', text: payload.weekLabel, size: 'sm', color: '#6b7280' },
            rateNote
              ? {
                  type: 'box',
                  layout: 'vertical',
                  backgroundColor: '#fff7ed',
                  cornerRadius: '6px',
                  paddingAll: '8px',
                  contents: [{ type: 'text', text: rateNote, size: 'xs', color: '#c2410c', wrap: true }],
                }
              : null,
            { type: 'text', text: `本週合計 ${money(payload.totalFee)}`, size: 'lg', weight: 'bold', color: '#ea580c' },
            {
              type: 'text',
              text: '若內容正確請按「✅ 正確無誤」；若有問題請按「⚠️ 異常回報」。',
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
          ],
        },
      },
    },
  ];
}

function money(value: number) {
  return `$${value.toLocaleString()}`;
}
