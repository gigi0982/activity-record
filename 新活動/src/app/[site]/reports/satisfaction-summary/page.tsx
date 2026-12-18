import Link from 'next/link';
import { AlertTriangle, CheckCircle, TrendingUp, Users } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import { normalizeSatisfactionSurveyRecords } from '@/lib/elder-care';
import { namesMissingIntakeDate, wasServedBetween } from '@/lib/elder-closure';
import { requirePageUser } from '@/lib/session';
import { todayTW } from '@/lib/utils';

const TARGET_RATE = 0.85; // 85% 參與率目標

// 半年期定義
function getHalfYearRange(year: number, half: 1 | 2) {
  const startMonth = half === 1 ? 0 : 6; // Jan or Jul
  const endMonth = half === 1 ? 6 : 12;
  const start = `${year}-${String(startMonth + 1).padStart(2, '0')}-01`;
  const end =
    half === 1
      ? `${year}-06-30`
      : `${year}-12-31`;
  return { start, end, label: half === 1 ? `${year} 上半年` : `${year} 下半年`, startMonth, endMonth };
}

function getCurrentHalf(): { year: number; half: 1 | 2 } {
  const today = todayTW();
  const year = Number(today.slice(0, 4));
  const half = Number(today.slice(5, 7)) <= 6 ? 1 : 2;
  return { year, half: half as 1 | 2 };
}

// 規則型分析與建議
function generateAnalysis(
  participationRate: number,
  avgScore: number | null,
  totalElders: number,
  respondedCount: number
) {
  const shortfall = Math.ceil(totalElders * TARGET_RATE) - respondedCount;
  const lines: string[] = [];

  // 參與率分析
  if (participationRate >= TARGET_RATE) {
    lines.push(`✅ 本期參與率 ${(participationRate * 100).toFixed(1)}%，已達 85% 目標。`);
  } else if (participationRate >= 0.6) {
    lines.push(
      `⚠️ 本期參與率 ${(participationRate * 100).toFixed(1)}%，距目標尚差 ${shortfall} 人（${((TARGET_RATE - participationRate) * 100).toFixed(1)}%）。`
    );
  } else {
    lines.push(
      `🚨 本期參與率 ${(participationRate * 100).toFixed(1)}%，嚴重低於 85% 目標，尚缺 ${shortfall} 人填寫。`
    );
  }

  // 分數分析
  if (avgScore !== null) {
    if (avgScore >= 4.5) {
      lines.push(`😊 平均滿意度 ${avgScore.toFixed(1)} 分，整體滿意度優良。`);
    } else if (avgScore >= 3.5) {
      lines.push(`🙂 平均滿意度 ${avgScore.toFixed(1)} 分，整體滿意度尚可，仍有提升空間。`);
    } else if (avgScore >= 2.5) {
      lines.push(`😐 平均滿意度 ${avgScore.toFixed(1)} 分，有部分長者與照顧者滿意度偏低，建議深入了解原因。`);
    } else {
      lines.push(`😟 平均滿意度僅 ${avgScore.toFixed(1)} 分，整體滿意度偏低，需立即檢討服務品質。`);
    }
  }

  return lines;
}

function generateStrategies(participationRate: number, avgScore: number | null) {
  const strategies: { title: string; actions: string[] }[] = [];

  if (participationRate < TARGET_RATE) {
    strategies.push({
      title: '提升滿意度調查參與率',
      actions: [
        '由個管師於關懷訪視時一對一協助填寫，降低填寫門檻',
        '每半年末（6月底、12月底）前兩週開始提醒，避免集中於最後幾天',
        '針對長期未填者優先電話關懷，確認是否有填寫困難',
        '可設計簡化版（單題量表）讓認知功能較弱的長者也能參與',
        '讓照顧者協助長者填寫並標注「代填」，仍可計入參與率',
        '在每次活動結束時口頭收集意見並協助填入系統',
      ],
    });
  }

  if (avgScore !== null && avgScore < 4.0) {
    strategies.push({
      title: '提升服務滿意度',
      actions: [
        '針對低分項目（1–2分）個別追蹤，了解具體不滿原因',
        '每季召開家屬說明會，讓照顧者了解據點服務現況與改善措施',
        '建立服務意見回饋機制，讓長者與家屬隨時可反映問題',
        '對連續兩期低分或下降趨勢的長者，優先安排個別面談',
      ],
    });
  }

  if (avgScore !== null && avgScore >= 4.0 && participationRate >= TARGET_RATE) {
    strategies.push({
      title: '維持並持續精進',
      actions: [
        '公告本期滿意度成果，鼓勵工作人員維持良好服務品質',
        '持續追蹤分數趨勢，避免因人員異動造成品質下滑',
        '將高分案例分享為最佳實踐，培訓新進人員',
      ],
    });
  }

  return strategies;
}

export default async function SatisfactionSummaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ year?: string; half?: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const sp = await searchParams;

  const current = getCurrentHalf();
  const year = Number(sp.year || current.year);
  const half = (Number(sp.half || current.half) === 2 ? 2 : 1) as 1 | 2;
  const period = getHalfYearRange(year, half);

  // 產出過去 4 個半年期清單（含目前）供切換
  const periodOptions: { year: number; half: 1 | 2; label: string }[] = [];
  let py = current.year;
  let ph = current.half;
  for (let i = 0; i < 4; i++) {
    periodOptions.push({ year: py, half: ph, label: getHalfYearRange(py, ph).label });
    if (ph === 1) { ph = 2; py -= 1; } else { ph = 1; }
  }

  // 含結案者；只排除已刪除（isActive=false 且無結案日期）的資料。
  const elders = await prisma.elder.findMany({
    where: { siteId, OR: [{ isActive: true }, { closureDate: { not: null } }] },
    select: {
      id: true,
      name: true,
      caseNumber: true,
      satisfactionSurveys: true,
      intakeDate: true,
      closureDate: true,
      serviceHistory: true,
      createdAt: true,
    },
    orderBy: { name: 'asc' },
  });
  const surveyed = elders.map((elder) => ({ elder, records: normalizeSatisfactionSurveyRecords(elder.satisfactionSurveys) }));

  type ElderResult = {
    id: string;
    name: string;
    caseNumber: string | null;
    isClosed: boolean;
    responded: boolean;
    score: number | null;
    note: string;
    surveyedAt: string | null;
  };

  // 當期服務名單：該期在案者，加上該期留有問卷者（例如收案日期晚於實際開始參加）。
  function periodResults({ start, end }: { start: string; end: string }): ElderResult[] {
    return surveyed.flatMap(({ elder, records }) => {
      // 找期內最新一筆
      const record = records.find((r) => r.surveyedAt >= start && r.surveyedAt <= end);
      if (!record && !wasServedBetween(elder, start, end)) return [];
      return [{
        id: elder.id,
        name: elder.name,
        caseNumber: elder.caseNumber,
        isClosed: Boolean(elder.closureDate),
        responded: !!record,
        score: record?.score ?? null,
        note: record?.note ?? '',
        surveyedAt: record?.surveyedAt ?? null,
      }];
    });
  }

  const results = periodResults(period);
  const missingIntakeNames = namesMissingIntakeDate(elders, period.start);

  const respondedCount = results.filter((r) => r.responded).length;
  const totalElders = results.length;
  const participationRate = totalElders > 0 ? respondedCount / totalElders : 0;
  const targetCount = Math.ceil(totalElders * TARGET_RATE);
  const scores = results.filter((r) => r.score !== null).map((r) => r.score as number);
  const avgScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null;

  // 分數分布
  const distribution = [1, 2, 3, 4, 5].map((s) => ({
    score: s,
    count: scores.filter((x) => x === s).length,
  }));

  const analysisLines = generateAnalysis(participationRate, avgScore, totalElders, respondedCount);
  const strategies = generateStrategies(participationRate, avgScore);

  const metTarget = participationRate >= TARGET_RATE;

  // 歷史半年期資料（4期）for 趨勢
  const historyPeriods = periodOptions.map(({ year: py, half: ph, label }) => {
    const rows = periodResults(getHalfYearRange(py, ph));
    const sc = rows.flatMap((r) => (r.score !== null ? [r.score] : []));
    const rate = rows.length > 0 ? sc.length / rows.length : 0;
    const avg = sc.length > 0 ? sc.reduce((a, b) => a + b, 0) / sc.length : null;
    return { label, year: py, half: ph, count: sc.length, rate, avg };
  });

  return (
    <div className="max-w-4xl mx-auto p-4">
      <BackLink href={`/${siteId}/reports/quarterly`} className="mb-4">返回</BackLink>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-fuchsia-600" />
            滿意度調查半年報
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">目標：每期參與率需達 85% 以上（名單依各期收案／結案日期計算）</p>
          {missingIntakeNames.length > 0 && (
            <p className="text-xs text-amber-700 mt-1">
              {missingIntakeNames.length} 位未填收案日期，暫以建檔日期判斷：{missingIntakeNames.join('、')}
            </p>
          )}
        </div>
        {/* 期別切換 */}
        <div className="flex flex-wrap gap-2">
          {periodOptions.map((opt) => {
            const active = opt.year === year && opt.half === half;
            return (
              <Link
                key={opt.label}
                href={`/${siteId}/reports/satisfaction-summary?year=${opt.year}&half=${opt.half}`}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  active
                    ? 'bg-fuchsia-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {opt.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* 摘要統計 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <StatCard label="期別" value={period.label} sub="" color="gray" />
        <StatCard
          label="參與率"
          value={`${(participationRate * 100).toFixed(1)}%`}
          sub={`${respondedCount} / ${totalElders} 人`}
          color={metTarget ? 'emerald' : 'red'}
        />
        <StatCard
          label="目標人數"
          value={`${targetCount} 人`}
          sub={metTarget ? '✅ 已達標' : `尚缺 ${targetCount - respondedCount} 人`}
          color={metTarget ? 'emerald' : 'amber'}
        />
        <StatCard
          label="平均滿意度"
          value={avgScore !== null ? `${avgScore.toFixed(2)} / 5` : '—'}
          sub={`共 ${scores.length} 筆填寫`}
          color={avgScore !== null && avgScore >= 4 ? 'emerald' : avgScore !== null && avgScore >= 3 ? 'amber' : 'red'}
        />
      </div>

      {/* 達標狀態橫幅 */}
      <div
        className={`mb-6 rounded-xl p-4 flex items-start gap-3 ${
          metTarget ? 'bg-emerald-50 border border-emerald-200' : 'bg-red-50 border border-red-200'
        }`}
      >
        {metTarget ? (
          <CheckCircle className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
        ) : (
          <AlertTriangle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
        )}
        <div className="text-sm">
          {analysisLines.map((line, i) => (
            <p key={i} className={metTarget ? 'text-emerald-800' : 'text-red-800'}>
              {line}
            </p>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {/* 分數分布 */}
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-700 mb-3">分數分布（{period.label}）</h2>
          {scores.length === 0 ? (
            <p className="text-sm text-gray-400">本期尚無填寫資料</p>
          ) : (
            <div className="space-y-2">
              {distribution.map(({ score, count }) => {
                const pct = scores.length > 0 ? (count / scores.length) * 100 : 0;
                return (
                  <div key={score} className="flex items-center gap-2 text-sm">
                    <span className="w-12 text-gray-600 font-medium">{score} 分</span>
                    <div className="flex-1 rounded-full bg-gray-100 h-4 overflow-hidden">
                      <div
                        className="h-4 rounded-full bg-fuchsia-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-10 text-right text-gray-500">{count} 人</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 歷史趨勢 */}
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-700 mb-3">歷史趨勢（近 4 期）</h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-gray-500 border-b">
                <th className="pb-1 text-left font-medium">期別</th>
                <th className="pb-1 text-center font-medium">參與率</th>
                <th className="pb-1 text-center font-medium">均分</th>
                <th className="pb-1 text-center font-medium">達標</th>
              </tr>
            </thead>
            <tbody>
              {historyPeriods.map((hp) => (
                <tr key={hp.label} className="border-b border-gray-50">
                  <td className="py-1.5 font-medium text-gray-700">{hp.label}</td>
                  <td className="py-1.5 text-center">
                    <span
                      className={`font-semibold ${hp.rate >= TARGET_RATE ? 'text-emerald-600' : 'text-red-500'}`}
                    >
                      {(hp.rate * 100).toFixed(0)}%
                    </span>
                    <span className="ml-1 text-gray-400">({hp.count}人)</span>
                  </td>
                  <td className="py-1.5 text-center text-gray-700">
                    {hp.avg !== null ? hp.avg.toFixed(1) : '—'}
                  </td>
                  <td className="py-1.5 text-center">
                    {hp.count === 0 ? '—' : hp.rate >= TARGET_RATE ? '✅' : '❌'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 因應策略 */}
      {strategies.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="text-sm font-bold text-amber-800 mb-3 flex items-center gap-1.5">
            💡 因應策略與解決建議
          </h2>
          {strategies.map((s) => (
            <div key={s.title} className="mb-4">
              <p className="text-sm font-semibold text-amber-900 mb-2">{s.title}</p>
              <ul className="space-y-1">
                {s.actions.map((action, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-amber-800">
                    <span className="mt-0.5 shrink-0 text-amber-500">▸</span>
                    {action}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* 未填寫名單 */}
      {results.filter((r) => !r.responded).length > 0 && (
        <div className="mb-6 rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-gray-500" />
            本期尚未填寫（{results.filter((r) => !r.responded).length} 人）
          </h2>
          <div className="flex flex-wrap gap-2">
            {results
              .filter((r) => !r.responded)
              .map((r) => (
                <Link
                  key={r.id}
                  href={`/${siteId}/elders/${r.id}`}
                  className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs text-gray-700 hover:bg-gray-100"
                >
                  {r.name}
                  {r.caseNumber ? ` (${r.caseNumber})` : ''}
                  {r.isClosed ? '・已結案' : ''}
                </Link>
              ))}
          </div>
        </div>
      )}

      {/* 已填寫詳細名單 */}
      {results.filter((r) => r.responded).length > 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-700 mb-3">
            本期已填寫明細（{respondedCount} 人）
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-gray-500 text-xs">
                  <th className="pb-2 text-left font-medium">姓名</th>
                  <th className="pb-2 text-center font-medium">填寫日期</th>
                  <th className="pb-2 text-center font-medium">分數</th>
                  <th className="pb-2 text-left font-medium pl-3">補充意見</th>
                </tr>
              </thead>
              <tbody>
                {results
                  .filter((r) => r.responded)
                  .map((r) => (
                    <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="py-2 font-medium text-gray-800">
                        <Link href={`/${siteId}/elders/${r.id}`} className="hover:underline">
                          {r.name}
                        </Link>
                      </td>
                      <td className="py-2 text-center text-gray-500">{r.surveyedAt}</td>
                      <td className="py-2 text-center">
                        <ScoreBadge score={r.score!} />
                      </td>
                      <td className="py-2 pl-3 text-gray-600 text-xs">{r.note || '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  color,
}: {
  label: string;
  value: string;
  sub: string;
  color: 'gray' | 'emerald' | 'red' | 'amber';
}) {
  const colors = {
    gray: 'bg-gray-50 border-gray-200',
    emerald: 'bg-emerald-50 border-emerald-200',
    red: 'bg-red-50 border-red-200',
    amber: 'bg-amber-50 border-amber-200',
  };
  const textColors = {
    gray: 'text-gray-800',
    emerald: 'text-emerald-800',
    red: 'text-red-700',
    amber: 'text-amber-800',
  };
  return (
    <div className={`rounded-xl border p-3 ${colors[color]}`}>
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={`text-lg font-bold ${textColors[color]}`}>{value}</div>
      {sub && <div className="text-xs text-gray-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const colors =
    score >= 4
      ? 'bg-emerald-100 text-emerald-700'
      : score >= 3
        ? 'bg-amber-100 text-amber-700'
        : 'bg-red-100 text-red-700';
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${colors}`}>
      {score} / 5
    </span>
  );
}
