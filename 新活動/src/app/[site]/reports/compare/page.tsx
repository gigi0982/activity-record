import Link from 'next/link';
import { ArrowLeft, GitCompare } from 'lucide-react';
import { prisma } from '@/lib/prisma';

function getQuarterRange(year: number, q: number) {
  const startMonth = (q - 1) * 3;
  return {
    start: new Date(year, startMonth, 1),
    end: new Date(year, startMonth + 3, 1),
  };
}

async function statsFor(siteId: string, year: number, q: number) {
  const { start, end } = getQuarterRange(year, q);
  const activities = await prisma.activity.findMany({
    where: { siteId, date: { gte: start, lt: end } },
    include: { _count: { select: { participants: true } }, participants: true },
  });
  const total = activities.length;
  const participants = activities.reduce((s, a) => s + a._count.participants, 0);
  let sumFocus = 0;
  let cnt = 0;
  for (const a of activities) {
    for (const p of a.participants) {
      if (p.focusScore) {
        sumFocus += p.focusScore;
        cnt++;
      }
    }
  }
  return {
    total,
    participants,
    avgFocus: cnt ? sumFocus / cnt : 0,
  };
}

export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ y1?: string; q1?: string; y2?: string; q2?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const now = new Date();
  const thisQ = Math.floor(now.getMonth() / 3) + 1;
  const y1 = Number(sp.y1 || now.getFullYear());
  const q1 = Number(sp.q1 || thisQ);
  const y2 = Number(sp.y2 || (thisQ === 1 ? now.getFullYear() - 1 : now.getFullYear()));
  const q2 = Number(sp.q2 || (thisQ === 1 ? 4 : thisQ - 1));

  const [s1, s2] = await Promise.all([statsFor(siteId, y1, q1), statsFor(siteId, y2, q2)]);

  function delta(a: number, b: number) {
    if (b === 0) return a > 0 ? '+∞' : '0';
    const pct = ((a - b) / b) * 100;
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <Link
        href={`/${siteId}/reports/quarterly`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-700 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft className="w-4 h-4" />
        返回季度報表
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <GitCompare className="w-5 h-5 text-indigo-600" />
        跨季度比較
      </h1>

      <form className="mb-4 bg-white rounded-xl shadow-sm p-3 grid grid-cols-2 gap-3">
        <div>
          <div className="text-xs text-gray-500 mb-1">A 季度</div>
          <div className="flex gap-2">
            <input
              name="y1"
              aria-label="A 季度年份"
              defaultValue={y1}
              type="number"
              className="w-24 px-2 py-1 border rounded text-sm"
            />
            <select
              name="q1"
              aria-label="A 季度"
              defaultValue={q1}
              className="bg-white px-2 py-1 border rounded text-sm"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  Q{n}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <div className="text-xs text-gray-500 mb-1">B 季度</div>
          <div className="flex gap-2">
            <input
              name="y2"
              aria-label="B 季度年份"
              defaultValue={y2}
              type="number"
              className="w-24 px-2 py-1 border rounded text-sm"
            />
            <select
              name="q2"
              aria-label="B 季度"
              defaultValue={q2}
              className="bg-white px-2 py-1 border rounded text-sm"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  Q{n}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="submit"
          className="col-span-2 rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500/40"
        >
          比較
        </button>
      </form>

      <div className="bg-white rounded-xl shadow-sm p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-left py-2">指標</th>
              <th className="text-right py-2">
                {y1} Q{q1}
              </th>
              <th className="text-right py-2">
                {y2} Q{q2}
              </th>
              <th className="text-right py-2">變化</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b">
              <td className="py-2">活動場次</td>
              <td className="text-right">{s1.total}</td>
              <td className="text-right">{s2.total}</td>
              <td className="text-right text-indigo-600">{delta(s1.total, s2.total)}</td>
            </tr>
            <tr className="border-b">
              <td className="py-2">參與人次</td>
              <td className="text-right">{s1.participants}</td>
              <td className="text-right">{s2.participants}</td>
              <td className="text-right text-indigo-600">
                {delta(s1.participants, s2.participants)}
              </td>
            </tr>
            <tr>
              <td className="py-2">平均專注力</td>
              <td className="text-right">{s1.avgFocus.toFixed(2)}</td>
              <td className="text-right">{s2.avgFocus.toFixed(2)}</td>
              <td className="text-right text-indigo-600">{delta(s1.avgFocus, s2.avgFocus)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
