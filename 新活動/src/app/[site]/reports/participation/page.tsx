import { BarChart3, Search, Sparkles, Table2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import { getQuickParticipantStatus, isAttendedParticipant } from '@/lib/quick-registration';
import { getMonthRange, todayTW } from '@/lib/utils';
import { requirePageUser } from '@/lib/session';
import { namesMissingIntakeDate, wasServedBetween } from '@/lib/elder-closure';

type Metric = {
  elderId: string;
  elderName: string;
  topic: string;
  totalSessions: number;
  attended: number;
  focusTotal: number;
  focusCount: number;
  interactionTotal: number;
  interactionCount: number;
  attentionTotal: number;
  attentionCount: number;
  unpaidCount: number;
  pendingCount: number;
  latestDate: string | null;
};

function formatDate(date: Date) {
  return date.toISOString().split('T')[0];
}

function average(total: number, count: number) {
  return count ? total / count : null;
}

function formatAverage(value: number | null) {
  return value === null ? '—' : value.toFixed(2);
}

function performanceAverage(metric: Metric) {
  const values = [
    average(metric.focusTotal, metric.focusCount),
    average(metric.interactionTotal, metric.interactionCount),
    average(metric.attentionTotal, metric.attentionCount),
  ].filter((value): value is number => value !== null);
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function performanceLabel(value: number | null) {
  if (value === null) return '尚未評分';
  if (value >= 4.5) return '表現穩定優良';
  if (value >= 3.5) return '表現良好';
  if (value >= 2.5) return '需觀察支持';
  return '建議調整活動';
}

function attendanceLabel(rate: number) {
  if (rate >= 80) return '高參與';
  if (rate >= 50) return '穩定參與';
  if (rate > 0) return '低頻參與';
  return '未參與';
}

export default async function ParticipationReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ month?: string; elderId?: string; topic?: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const sp = await searchParams;
  const month = sp.month || todayTW().slice(0, 7);
  const selectedElderId = sp.elderId || 'all';
  const selectedTopic = sp.topic || 'all';
  const { start, end } = getMonthRange(month);

  const [candidates, activities] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, OR: [{ isActive: true }, { closureDate: { not: null } }, { participants: { some: { activity: { siteId, date: { gte: start, lt: end } } } } }] },
      select: { id: true, name: true, isActive: true, intakeDate: true, closureDate: true, createdAt: true, serviceHistory: true },
      orderBy: { name: 'asc' },
    }),
    prisma.activity.findMany({
      where: { siteId, date: { gte: start, lt: end } },
      select: {
        date: true,
        topic: true,
        participants: {
          select: {
            elderId: true,
            focusScore: true,
            interactionScore: true,
            attentionScore: true,
            notes: true,
          },
        },
      },
      orderBy: [{ date: 'asc' }, { time: 'asc' }],
    }),
  ]);

  // 結案者只要當月在服務期間內（即使沒出席）或有列名，就要算進平均，結案前後同一個月的數字才不會變。
  const listedIds = new Set(activities.flatMap((activity) => activity.participants.map((participant) => participant.elderId)));
  const lastDay = formatDate(new Date(end.getTime() - 86_400_000));
  const elders = candidates.filter(
    (elder) => elder.isActive || listedIds.has(elder.id) || wasServedBetween(elder, formatDate(start), lastDay)
  );

  const topics = [...new Set(activities.map((activity) => activity.topic))].sort((a, b) =>
    a.localeCompare(b, 'zh-Hant')
  );
  const filteredTopics = selectedTopic === 'all' ? topics : topics.filter((topic) => topic === selectedTopic);
  const filteredElders =
    selectedElderId === 'all' ? elders : elders.filter((elder) => elder.id === selectedElderId);

  const metrics = new Map<string, Metric>();
  for (const elder of filteredElders) {
    for (const topic of filteredTopics) {
      metrics.set(`${elder.id}:${topic}`, {
        elderId: elder.id,
        elderName: elder.name,
        topic,
        // 收案前、結案後的場次不算進分母；名單上有這位長者的場次一定算。
        totalSessions: activities.filter((activity) => {
          if (activity.topic !== topic) return false;
          const day = formatDate(activity.date);
          return activity.participants.some((participant) => participant.elderId === elder.id) || wasServedBetween(elder, day, day);
        }).length,
        attended: 0,
        focusTotal: 0,
        focusCount: 0,
        interactionTotal: 0,
        interactionCount: 0,
        attentionTotal: 0,
        attentionCount: 0,
        unpaidCount: 0,
        pendingCount: 0,
        latestDate: null,
      });
    }
  }

  for (const activity of activities) {
    if (!filteredTopics.includes(activity.topic)) continue;
    const dateText = formatDate(activity.date);
    for (const participant of activity.participants) {
      const metric = metrics.get(`${participant.elderId}:${activity.topic}`);
      if (!metric) continue;

      const quickStatus = getQuickParticipantStatus(participant.notes);
      if (quickStatus === 'unpaid') metric.unpaidCount += 1;
      if (quickStatus === 'pending') metric.pendingCount += 1;
      if (!isAttendedParticipant(participant.notes)) continue;
      metric.attended += 1;
      metric.latestDate = dateText;
      if (participant.focusScore) {
        metric.focusTotal += participant.focusScore;
        metric.focusCount += 1;
      }
      if (participant.interactionScore) {
        metric.interactionTotal += participant.interactionScore;
        metric.interactionCount += 1;
      }
      if (participant.attentionScore) {
        metric.attentionTotal += participant.attentionScore;
        metric.attentionCount += 1;
      }
    }
  }

  const rows = [...metrics.values()]
    .filter((metric) => metric.totalSessions > 0)
    .sort((a, b) => {
      const rateA = a.totalSessions ? a.attended / a.totalSessions : 0;
      const rateB = b.totalSessions ? b.attended / b.totalSessions : 0;
      return b.attended - a.attended || rateB - rateA || a.elderName.localeCompare(b.elderName, 'zh-Hant');
    });

  const totalSessions = activities.length;
  const totalAttendance = rows.reduce((sum, row) => sum + row.attended, 0);
  const averageAttendanceRate =
    rows.length > 0
      ? rows.reduce((sum, row) => sum + (row.totalSessions ? row.attended / row.totalSessions : 0), 0) /
        rows.length
      : 0;
  const scoredRows = rows
    .map((row) => performanceAverage(row))
    .filter((value): value is number => value !== null);
  const averagePerformance =
    scoredRows.length > 0 ? scoredRows.reduce((sum, value) => sum + value, 0) / scoredRows.length : null;
  const highEngagementRows = rows.filter((row) => row.totalSessions > 0 && row.attended / row.totalSessions >= 0.8);
  const needsFollowUpRows = rows.filter((row) => {
    const rate = row.totalSessions ? (row.attended / row.totalSessions) * 100 : 0;
    const performance = performanceAverage(row);
    return row.attended > 0 && (rate < 50 || (performance !== null && performance < 3));
  });
  const topRows = rows.slice(0, 5);
  const missingIntakeNames = namesMissingIntakeDate(elders, formatDate(start));

  return (
    <div className="mx-auto max-w-6xl p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <div className="mb-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-sky-600 p-5 text-white shadow-sm">
        <div className="flex items-center gap-2 text-sm opacity-90">
          <BarChart3 className="h-4 w-4" />
          評鑑資料
        </div>
        <h1 className="mt-1 text-2xl font-bold">長者活動分析</h1>
        <p className="mt-2 text-sm text-indigo-50">
          依月份、長者與活動主題分析出席率、參與頻率與專注/人際/注意力表現。
        </p>
        {missingIntakeNames.length > 0 && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {missingIntakeNames.length} 位未填收案日期，場次暫以建檔日期起算：{missingIntakeNames.join('、')}
          </p>
        )}
      </div>

      <form className="mb-4 grid gap-3 rounded-xl bg-white p-4 shadow-sm md:grid-cols-[1fr_1fr_1fr_auto]">
        <div>
          <label htmlFor="month" className="mb-1 block text-xs font-medium text-gray-500">
            月份
          </label>
          <input
            id="month"
            type="month"
            name="month"
            defaultValue={month}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="elderId" className="mb-1 block text-xs font-medium text-gray-500">
            長者
          </label>
          <select
            id="elderId"
            name="elderId"
            defaultValue={selectedElderId}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">全部長者</option>
            {elders.map((elder) => (
              <option key={elder.id} value={elder.id}>
                {elder.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="topic" className="mb-1 block text-xs font-medium text-gray-500">
            活動主題
          </label>
          <select
            id="topic"
            name="topic"
            defaultValue={selectedTopic}
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            <option value="all">全部活動</option>
            {topics.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="mt-5 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500/40"
        >
          <Search className="h-4 w-4" />
          分析
        </button>
      </form>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="本月活動場次" value={totalSessions} />
        <Stat label="分析列數" value={rows.length} />
        <Stat label="參與人次" value={totalAttendance} />
        <Stat label="平均出席率" value={`${(averageAttendanceRate * 100).toFixed(0)}%`} />
        <Stat label="平均表現" value={formatAverage(averagePerformance)} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
            <Table2 className="h-4 w-4 text-indigo-600" />
            月度長者 × 活動出席率與表現
          </h2>
          <div className="overflow-x-auto">
            <table className="min-w-[920px] w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-xs text-gray-500">
                  <th className="px-3 py-2 text-left">長者</th>
                  <th className="px-3 py-2 text-left">活動</th>
                  <th className="px-3 py-2 text-right">出席</th>
                  <th className="px-3 py-2 text-right">出席率</th>
                  <th className="px-3 py-2 text-right">專注</th>
                  <th className="px-3 py-2 text-right">人際</th>
                  <th className="px-3 py-2 text-right">注意</th>
                  <th className="px-3 py-2 text-left">分析</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-sm text-gray-400">
                      此月份或篩選條件尚無可分析資料
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const rate = row.totalSessions ? (row.attended / row.totalSessions) * 100 : 0;
                    const performance = performanceAverage(row);
                    return (
                      <tr key={`${row.elderId}:${row.topic}`} className="border-b last:border-0">
                        <td className="px-3 py-2 font-medium text-gray-800">{row.elderName}</td>
                        <td className="px-3 py-2 text-gray-700">{row.topic}</td>
                        <td className="px-3 py-2 text-right text-gray-700">
                          {row.attended}/{row.totalSessions}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <RateBadge rate={rate} />
                        </td>
                        <td className="px-3 py-2 text-right text-gray-700">
                          {formatAverage(average(row.focusTotal, row.focusCount))}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-700">
                          {formatAverage(average(row.interactionTotal, row.interactionCount))}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-700">
                          {formatAverage(average(row.attentionTotal, row.attentionCount))}
                        </td>
                        <td className="px-3 py-2 text-xs text-gray-600">
                          {attendanceLabel(rate)} · {performanceLabel(performance)}
                          {(row.unpaidCount > 0 || row.pendingCount > 0) && (
                            <span className="ml-1 text-amber-700">
                              （欠卡 {row.unpaidCount}、待確認 {row.pendingCount}，待確認不計出席）
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
              <Sparkles className="h-4 w-4 text-amber-500" />
              評鑑分析重點
            </h2>
            <ul className="space-y-2 text-sm text-gray-700">
              <li>高參與組合：{highEngagementRows.length} 筆，可作為下月活動延續依據。</li>
              <li>需追蹤組合：{needsFollowUpRows.length} 筆，建議檢討活動難度、時段或個別支持。</li>
              <li>
                平均表現：
                {averagePerformance === null
                  ? '尚無評分，建議活動紀錄補上專注/人際/注意力。'
                  : `${averagePerformance.toFixed(2)}，${performanceLabel(averagePerformance)}。`}
              </li>
              <li>
                月度出席率：
                {(averageAttendanceRate * 100).toFixed(0)}%，可與季度報表交叉檢討活動規劃。
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-gray-800">參與頻率 Top 5</h2>
            {topRows.length === 0 ? (
              <p className="text-sm text-gray-400">尚無資料</p>
            ) : (
              <div className="space-y-3">
                {topRows.map((row) => {
                  const rate = row.totalSessions ? (row.attended / row.totalSessions) * 100 : 0;
                  return (
                    <div key={`${row.elderId}:${row.topic}:top`}>
                      <div className="mb-1 flex justify-between gap-3 text-xs">
                        <span className="truncate font-medium text-gray-700">
                          {row.elderName}｜{row.topic}
                        </span>
                        <span className="shrink-0 text-gray-500">{rate.toFixed(0)}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100">
                        <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${rate}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-white p-3 shadow-sm">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-gray-800">{value}</div>
    </div>
  );
}

function RateBadge({ rate }: { rate: number }) {
  const color =
    rate >= 80
      ? 'bg-emerald-50 text-emerald-700'
      : rate >= 50
        ? 'bg-sky-50 text-sky-700'
        : rate > 0
          ? 'bg-amber-50 text-amber-700'
          : 'bg-gray-100 text-gray-500';

  return (
    <span className={`inline-flex min-w-14 justify-center rounded-full px-2 py-1 text-xs font-semibold ${color}`}>
      {rate.toFixed(0)}%
    </span>
  );
}
