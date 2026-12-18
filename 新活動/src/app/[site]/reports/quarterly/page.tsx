import Link from 'next/link';
import { BarChart3, Lightbulb } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import {
  AM_LABEL,
  PM_LABEL,
  QUICK_AUTO_CREATED_BY,
  QUICK_AUTO_DRIVER_NOTE,
  getQuickParticipantStatus,
  isAttendedParticipant,
} from '@/lib/quick-registration';
import { namesMissingIntakeDate, serviceCoverage } from '@/lib/elder-closure';
import { formatDate, getQuarterRange, todayTW } from '@/lib/utils';
import { requirePageUser } from '@/lib/session';

export default async function QuarterlyPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ year?: string; q?: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const sp = await searchParams;
  const today = todayTW();
  const year = Number(sp.year || today.slice(0, 4));
  const q = Number(sp.q || Math.ceil(Number(today.slice(5, 7)) / 3));
  const { start, end } = getQuarterRange(year, q);

  const [activities, quickFinanceRecords, quickDriverTrips, elders] = await Promise.all([
    prisma.activity.findMany({
      where: { siteId, date: { gte: start, lt: end } },
      select: {
        topic: true,
        time: true,
        participants: {
          select: { elderId: true, notes: true, focusScore: true, interactionScore: true, attentionScore: true },
        },
      },
    }),
    prisma.financeRecord.findMany({
      where: {
        siteId,
        date: { gte: start, lt: end },
        createdBy: QUICK_AUTO_CREATED_BY,
        category: {
          in: ['餐費收入', '外傭餐費收入', '交通自付額', '外傭交通費', '自費活動費', '駕駛薪資'],
        },
      },
      select: { type: true, category: true, amount: true, description: true },
    }),
    prisma.driverTrip.findMany({
      where: {
        siteId,
        date: { gte: start, lt: end },
        notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
      },
      select: { direction: true, fee: true, notes: true },
    }),
    // 排除已刪除（停用且無結案日期）的長者；當季名單在下面依收結案日期判斷。
    prisma.elder.findMany({
      where: { siteId, OR: [{ isActive: true }, { closureDate: { not: null } }] },
      select: { id: true, name: true, intakeDate: true, closureDate: true, serviceHistory: true, createdAt: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const total = activities.length;
  const attendedCounts = new Map(
    activities.map((activity) => [activity, activity.participants.filter((p) => isAttendedParticipant(p.notes))])
  );
  const attended = [...attendedCounts.values()].flat();
  const totalParticipants = attended.length;
  const avgAttendance = total ? totalParticipants / total : 0;
  const quarterStart = formatDate(start);
  const { rosterCount, rate: coverageRate } = serviceCoverage(
    elders,
    quarterStart,
    formatDate(new Date(end.getTime() - 1)),
    new Set(attended.map((participant) => participant.elderId))
  );
  const missingIntakeNames = namesMissingIntakeDate(elders, quarterStart);

  const topicStats = new Map<string, { sessions: number; participants: number }>();
  const timeStats = new Map<string, { sessions: number; participants: number }>();
  const scoreStats = {
    focus: { total: 0, count: 0 },
    interaction: { total: 0, count: 0 },
    attention: { total: 0, count: 0 },
  };
  let unpaidParticipantCount = 0;
  let pendingParticipantCount = 0;

  for (const a of activities) {
    const attendedCount = attendedCounts.get(a)?.length ?? 0;
    const topic = topicStats.get(a.topic) || { sessions: 0, participants: 0 };
    topic.sessions += 1;
    topic.participants += attendedCount;
    topicStats.set(a.topic, topic);

    const timeLabel = a.time || '未填時段';
    const time = timeStats.get(timeLabel) || { sessions: 0, participants: 0 };
    time.sessions += 1;
    time.participants += attendedCount;
    timeStats.set(timeLabel, time);

    for (const p of a.participants) {
      const quickStatus = getQuickParticipantStatus(p.notes);
      if (quickStatus === 'unpaid') unpaidParticipantCount += 1;
      if (quickStatus === 'pending') pendingParticipantCount += 1;
      if (!isAttendedParticipant(p.notes)) continue;
      if (p.focusScore) {
        scoreStats.focus.total += p.focusScore;
        scoreStats.focus.count += 1;
      }
      if (p.interactionScore) {
        scoreStats.interaction.total += p.interactionScore;
        scoreStats.interaction.count += 1;
      }
      if (p.attentionScore) {
        scoreStats.attention.total += p.attentionScore;
        scoreStats.attention.count += 1;
      }
    }
  }

  const avgFocusValue = average(scoreStats.focus.total, scoreStats.focus.count);
  const avgInteractionValue = average(scoreStats.interaction.total, scoreStats.interaction.count);
  const avgAttentionValue = average(scoreStats.attention.total, scoreStats.attention.count);
  const avgFocus = formatAverage(avgFocusValue);
  const avgInteraction = formatAverage(avgInteractionValue);
  const avgAttention = formatAverage(avgAttentionValue);

  const topTopics = [...topicStats.entries()]
    .sort((a, b) => b[1].participants - a[1].participants || b[1].sessions - a[1].sessions)
    .slice(0, 10);
  const timeRows = [AM_LABEL, PM_LABEL, ...[...timeStats.keys()].filter((key) => key !== AM_LABEL && key !== PM_LABEL)]
    .map((label) => [label, timeStats.get(label) || { sessions: 0, participants: 0 }] as const)
    .filter(([label, value]) => value.sessions > 0 || [AM_LABEL, PM_LABEL].includes(label));

  const quickSummary = quickFinanceRecords.reduce(
    (summary, record) => {
      const amount = Number(record.amount);
      if (record.category === '餐費收入') {
        summary.elderMeals += 1;
        summary.mealIncome += amount;
      } else if (record.category === '外傭餐費收入') {
        summary.caregiverMeals += 1;
        summary.caregiverMealIncome += amount;
      } else if (record.category === '交通自付額') {
        summary.elderTransportIncome += amount;
      } else if (record.category === '外傭交通費') {
        summary.caregiverTransportIncome += amount;
      } else if (record.category === '自費活動費') {
        summary.selfPaySessions += 1;
        summary.selfPayIncome += amount;
      } else if (record.category === '駕駛薪資') {
        summary.driverExpense += amount;
      }
      return summary;
    },
    {
      elderMeals: 0,
      caregiverMeals: 0,
      mealIncome: 0,
      caregiverMealIncome: 0,
      elderTransportIncome: 0,
      caregiverTransportIncome: 0,
      selfPaySessions: 0,
      selfPayIncome: 0,
      driverExpense: 0,
    }
  );

  const caregiverTripCount = quickDriverTrips.filter((trip) =>
    trip.notes?.includes('外傭')
  ).length;
  const elderTripCount = quickDriverTrips.length - caregiverTripCount;
  const serviceRows = [
    { label: '長者搭車', value: elderTripCount, suffix: '趟', color: 'blue' as const },
    { label: '外傭搭車', value: caregiverTripCount, suffix: '趟', color: 'purple' as const },
    { label: '長者用餐', value: quickSummary.elderMeals, suffix: '份', color: 'orange' as const },
    { label: '外傭用餐', value: quickSummary.caregiverMeals, suffix: '份', color: 'amber' as const },
    { label: '自費時段', value: quickSummary.selfPaySessions, suffix: '次', color: 'emerald' as const },
    { label: '欠卡', value: unpaidParticipantCount, suffix: '人次', color: 'slate' as const },
    { label: '待確認', value: pendingParticipantCount, suffix: '人次', color: 'rose' as const },
  ];
  const maxServiceValue = Math.max(1, ...serviceRows.map((row) => row.value));
  const maxTopicParticipants = Math.max(1, ...topTopics.map(([, value]) => value.participants));
  const maxTimeParticipants = Math.max(1, ...timeRows.map(([, value]) => value.participants));
  const planningNotes = buildPlanningNotes({
    total,
    avgAttendance,
    rosterCount,
    coverageRate,
    topTopic: topTopics[0]?.[0],
    avgFocusValue,
    avgInteractionValue,
    avgAttentionValue,
    caregiverTripCount,
    elderTripCount,
    selfPaySessions: quickSummary.selfPaySessions,
    unpaidParticipantCount,
    pendingParticipantCount,
  });

  return (
    <div className="max-w-3xl mx-auto p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-sky-600" />
        季度報表
      </h1>

      <form className="mb-4 flex gap-2">
        <select
          name="year"
          aria-label="選擇年份"
          defaultValue={year}
          className="bg-white px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          {[year - 1, year, year + 1].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select
          name="q"
          aria-label="選擇季度"
          defaultValue={q}
          className="bg-white px-3 py-2 border border-gray-300 rounded-lg text-sm"
        >
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              Q{n}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30"
        >
          查詢
        </button>
        <Link
          href={`/${siteId}/reports/compare`}
          className="rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30"
        >
          跨季比較 →
        </Link>
        <Link
          href={`/${siteId}/reports/participation`}
          className="rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30"
        >
          長者分析 →
        </Link>
      </form>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Stat label="活動場次" value={total} />
        <Stat label="參與人次" value={totalParticipants} />
        <Stat label="平均報到" value={avgAttendance ? `${avgAttendance.toFixed(1)} 人/場` : '—'} />
        <Stat label="涵蓋率" value={rosterCount ? `${coverageRate.toFixed(0)}%` : '—'} />
      </div>

      <p className="-mt-2 mb-3 text-xs text-gray-500">
        涵蓋率以本季服務名單 {rosterCount} 人為分母（依收案／結案日期計算）。
      </p>
      {missingIntakeNames.length > 0 && (
        <p className="-mt-2 mb-3 text-xs text-amber-700">
          {missingIntakeNames.length} 位未填收案日期，暫以建檔日期判斷：{missingIntakeNames.join('、')}
        </p>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Stat label="平均專注力" value={avgFocus} />
        <Stat label="平均人際互動" value={avgInteraction} />
        <Stat label="長者/外傭搭車" value={`${elderTripCount}/${caregiverTripCount} 趟`} />
        <Stat label="欠卡/待確認" value={`${unpaidParticipantCount}/${pendingParticipantCount} 人次`} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <Stat
          label="自費與交通收入"
          value={`$${(
            quickSummary.selfPayIncome +
            quickSummary.elderTransportIncome +
            quickSummary.caregiverTransportIncome
          ).toLocaleString()}`}
        />
        <Stat
          label="午餐收入"
          value={`$${(quickSummary.mealIncome + quickSummary.caregiverMealIncome).toLocaleString()}`}
        />
        <Stat label="駕駛薪資" value={`$${quickSummary.driverExpense.toLocaleString()}`} />
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4 mb-4">
        <h3 className="font-semibold text-sm text-gray-700 mb-2">平均評分</h3>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <div className="text-xs text-gray-500">專注力</div>
            <div className="text-2xl font-bold text-sky-700">{avgFocus}</div>
            <ScoreBar value={avgFocusValue} color="sky" />
          </div>
          <div>
            <div className="text-xs text-gray-500">人際互動</div>
            <div className="text-2xl font-bold text-emerald-700">{avgInteraction}</div>
            <ScoreBar value={avgInteractionValue} color="emerald" />
          </div>
          <div>
            <div className="text-xs text-gray-500">注意力</div>
            <div className="text-2xl font-bold text-purple-700">{avgAttention}</div>
            <ScoreBar value={avgAttentionValue} color="purple" />
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 mb-4">
        <div className="bg-white rounded-xl shadow-sm p-4">
          <h3 className="font-semibold text-sm text-gray-700 mb-3">時段報到圖</h3>
          <div className="space-y-3">
            {timeRows.length === 0 ? (
              <p className="text-xs text-gray-400">無資料</p>
            ) : (
              timeRows.map(([label, value]) => (
                <ChartBar
                  key={label}
                  label={label}
                  value={value.participants}
                  suffix={`人次 / ${value.sessions} 場`}
                  percent={(value.participants / maxTimeParticipants) * 100}
                  color={label === PM_LABEL ? 'emerald' : 'sky'}
                />
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm p-4">
          <h3 className="font-semibold text-sm text-gray-700 mb-3">快速登記服務量</h3>
          <div className="space-y-3">
            {serviceRows.map((row) => (
              <ChartBar
                key={row.label}
                label={row.label}
                value={row.value}
                suffix={row.suffix}
                percent={(row.value / maxServiceValue) * 100}
                color={row.color}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4 mb-4">
        <h3 className="font-semibold text-sm text-gray-700 mb-2">熱門主題 Top 10</h3>
        {topTopics.length === 0 ? (
          <p className="text-xs text-gray-400">無資料</p>
        ) : (
          <div className="space-y-3">
            {topTopics.map(([topic, value]) => (
              <ChartBar
                key={topic}
                label={topic}
                value={value.participants}
                suffix={`人次 / ${value.sessions} 場`}
                percent={(value.participants / maxTopicParticipants) * 100}
                color="indigo"
              />
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-800">
          <Lightbulb className="h-4 w-4" />
          下一季活動規劃檢討
        </h3>
        <ul className="space-y-1 text-sm text-amber-800">
          {planningNotes.map((note) => (
            <li key={note}>• {note}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white rounded-xl shadow-sm p-3">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-xl font-bold text-gray-800">{value}</div>
    </div>
  );
}

function average(total: number, count: number) {
  return count ? total / count : null;
}

function formatAverage(value: number | null) {
  return value === null ? '—' : value.toFixed(2);
}

function ScoreBar({ value, color }: { value: number | null; color: 'sky' | 'emerald' | 'purple' }) {
  const colorClass = {
    sky: 'bg-sky-500',
    emerald: 'bg-emerald-500',
    purple: 'bg-purple-500',
  }[color];
  const width = value === null ? 0 : Math.min(100, (value / 5) * 100);

  return (
    <div className="mt-2 h-2 rounded-full bg-gray-100">
      <div className={`h-2 rounded-full ${colorClass}`} style={{ width: `${width}%` }} />
    </div>
  );
}

function ChartBar({
  label,
  value,
  suffix,
  percent,
  color,
}: {
  label: string;
  value: number;
  suffix: string;
  percent: number;
  color: 'sky' | 'emerald' | 'blue' | 'purple' | 'orange' | 'amber' | 'indigo' | 'slate' | 'rose';
}) {
  const colorClass = {
    sky: 'bg-sky-500',
    emerald: 'bg-emerald-500',
    blue: 'bg-blue-500',
    purple: 'bg-purple-500',
    orange: 'bg-orange-500',
    amber: 'bg-amber-500',
    indigo: 'bg-indigo-500',
    slate: 'bg-slate-500',
    rose: 'bg-rose-500',
  }[color];

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3 text-xs">
        <span className="truncate font-medium text-gray-700">{label}</span>
        <span className="shrink-0 text-gray-500">
          {value.toLocaleString()} {suffix}
        </span>
      </div>
      <div className="h-2 rounded-full bg-gray-100">
        <div
          className={`h-2 rounded-full ${colorClass}`}
          style={{ width: value === 0 ? '0%' : `${Math.max(4, percent)}%` }}
        />
      </div>
    </div>
  );
}

function buildPlanningNotes({
  total,
  avgAttendance,
  rosterCount,
  coverageRate,
  topTopic,
  avgFocusValue,
  avgInteractionValue,
  avgAttentionValue,
  caregiverTripCount,
  elderTripCount,
  selfPaySessions,
  unpaidParticipantCount,
  pendingParticipantCount,
}: {
  total: number;
  avgAttendance: number;
  rosterCount: number;
  coverageRate: number;
  topTopic?: string;
  avgFocusValue: number | null;
  avgInteractionValue: number | null;
  avgAttentionValue: number | null;
  caregiverTripCount: number;
  elderTripCount: number;
  selfPaySessions: number;
  unpaidParticipantCount: number;
  pendingParticipantCount: number;
}) {
  if (total === 0) {
    return ['本季尚無活動資料；下季先以固定上/下午時段建立可比較的出席基準。'];
  }

  const notes: string[] = [];
  if (topTopic) {
    notes.push(`延續高參與主題「${topTopic}」，並安排相近但難度分層的活動以維持參與動機。`);
  }
  if (rosterCount > 0 && coverageRate < 70) {
    notes.push(`本季涵蓋率 ${coverageRate.toFixed(0)}%，下季可針對低出席長者安排提醒、交通或家屬溝通。`);
  } else {
    notes.push('本季長者涵蓋率穩定，下季可用主題輪替避免單一活動類型疲乏。');
  }
  if (avgAttendance > 0 && rosterCount > 0 && avgAttendance < rosterCount * 0.5) {
    notes.push('平均每場報到未達本季服務名單半數，建議檢討時段、交通安排與活動吸引力。');
  }

  const lowestScore = [
    ['專注力', avgFocusValue],
    ['人際互動', avgInteractionValue],
    ['注意力', avgAttentionValue],
  ]
    .filter(([, value]) => value !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1]))[0];
  if (lowestScore && Number(lowestScore[1]) < 4) {
    notes.push(`評分較需加強的是${lowestScore[0]}，下季可增加小組互動、明確步驟與短回饋活動。`);
  }
  if (caregiverTripCount > 0) {
    notes.push(`外傭搭車 ${caregiverTripCount} 趟，排課時可同步檢討車趟、人力與外傭用餐需求。`);
  } else if (elderTripCount > 0) {
    notes.push(`長者搭車 ${elderTripCount} 趟，交通需求已能納入收費與駕駛薪資追蹤。`);
  }
  if (selfPaySessions > 0) {
    notes.push(`自費時段 ${selfPaySessions} 次，下季可比對主題參與度與收費接受度。`);
  }
  if (unpaidParticipantCount > 0 || pendingParticipantCount > 0) {
    notes.push(`欠卡 ${unpaidParticipantCount} 人次、待確認 ${pendingParticipantCount} 人次（不計出席），建議於季末前完成資料確認。`);
  }

  return notes.slice(0, 5);
}
