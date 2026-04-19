import Link from 'next/link';
import { ArrowLeft, BarChart3 } from 'lucide-react';
import { prisma } from '@/lib/prisma';

function getQuarterRange(year: number, q: number) {
  const startMonth = (q - 1) * 3;
  return {
    start: new Date(year, startMonth, 1),
    end: new Date(year, startMonth + 3, 1),
  };
}

export default async function QuarterlyPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ year?: string; q?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const now = new Date();
  const year = Number(sp.year || now.getFullYear());
  const q = Number(sp.q || Math.floor(now.getMonth() / 3) + 1);
  const { start, end } = getQuarterRange(year, q);

  const activities = await prisma.activity.findMany({
    where: { siteId, date: { gte: start, lt: end } },
    include: { participants: true },
  });

  const total = activities.length;
  const totalParticipants = activities.reduce((s, a) => s + a.participants.length, 0);

  // 主題統計
  const topicCount: Record<string, number> = {};
  let totalFocus = 0;
  let totalInteraction = 0;
  let totalAttention = 0;
  let scoreCount = 0;

  for (const a of activities) {
    topicCount[a.topic] = (topicCount[a.topic] || 0) + 1;
    for (const p of a.participants) {
      if (p.focusScore || p.interactionScore || p.attentionScore) scoreCount++;
      totalFocus += p.focusScore || 0;
      totalInteraction += p.interactionScore || 0;
      totalAttention += p.attentionScore || 0;
    }
  }

  const avgFocus = scoreCount ? (totalFocus / scoreCount).toFixed(2) : '—';
  const avgInteraction = scoreCount ? (totalInteraction / scoreCount).toFixed(2) : '—';
  const avgAttention = scoreCount ? (totalAttention / scoreCount).toFixed(2) : '—';

  const topTopics = Object.entries(topicCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  return (
    <div className="max-w-3xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-sky-600" />
        季度報表
      </h1>

      <form className="mb-4 flex gap-2">
        <select
          name="year"
          defaultValue={year}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        >
          {[year - 1, year, year + 1].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select
          name="q"
          defaultValue={q}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        >
          {[1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              Q{n}
            </option>
          ))}
        </select>
        <button type="submit" className="px-4 py-2 bg-white border rounded-lg text-sm">
          查詢
        </button>
        <Link
          href={`/${siteId}/reports/compare`}
          className="px-4 py-2 bg-white border rounded-lg text-sm hover:bg-gray-50"
        >
          跨季比較 →
        </Link>
      </form>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Stat label="活動場次" value={total} />
        <Stat label="參與人次" value={totalParticipants} />
        <Stat label="平均專注力" value={avgFocus} />
        <Stat label="平均人際互動" value={avgInteraction} />
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4 mb-4">
        <h3 className="font-semibold text-sm text-gray-700 mb-2">平均評分</h3>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <div className="text-xs text-gray-500">專注力</div>
            <div className="text-2xl font-bold text-sky-700">{avgFocus}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500">人際互動</div>
            <div className="text-2xl font-bold text-emerald-700">{avgInteraction}</div>
          </div>
          <div>
            <div className="text-xs text-gray-500">注意力</div>
            <div className="text-2xl font-bold text-purple-700">{avgAttention}</div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4">
        <h3 className="font-semibold text-sm text-gray-700 mb-2">熱門主題 Top 10</h3>
        {topTopics.length === 0 ? (
          <p className="text-xs text-gray-400">無資料</p>
        ) : (
          <ol className="space-y-1">
            {topTopics.map(([topic, count]) => (
              <li key={topic} className="flex justify-between text-sm">
                <span className="text-gray-700">{topic}</span>
                <span className="text-gray-500">{count} 場</span>
              </li>
            ))}
          </ol>
        )}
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
