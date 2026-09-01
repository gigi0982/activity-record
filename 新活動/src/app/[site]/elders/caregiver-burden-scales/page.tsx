import { BarChart3, CheckCircle2, Clock, TrendingUp } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { normalizeCaregiverBurdenScaleRecords } from '@/lib/elder-care';
import { calcBurdenLevel, burdenLevelBadgeClass } from '@/lib/caregiver-burden';
import { normalizePage, paginateItems } from '@/lib/pagination';
import { Pagination } from '@/components/Pagination';
import {
  ElderTrackingPageShell,
  EmptyTrackingState,
} from '../ElderTrackingSummary';
import { GenerateLinkButton } from './GenerateLinkButton';

export default async function ElderCaregiverBurdenScalesPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { site: siteId } = await params;
  const requestedPage = normalizePage((await searchParams).page);
  const [elders, onlineSurveys] = await Promise.all([
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: { id: true, name: true, caseNumber: true, caregiverBurdenScales: true },
      orderBy: { name: 'asc' },
    }),
    prisma.caregiverBurdenSurvey.findMany({
      where: { siteId },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  // ── 線上填寫彙整 ──────────────────────────────────────────
  const submittedSurveys = onlineSurveys.filter((s) => s.submittedAt && s.totalScore !== null);
  const pendingSurveys = onlineSurveys.filter((s) => !s.submittedAt);

  // 依長者 id 分組最新已提交的線上量表
  const latestOnlineByElder = new Map<string, typeof submittedSurveys[0]>();
  for (const s of submittedSurveys) {
    if (!latestOnlineByElder.has(s.elderId)) latestOnlineByElder.set(s.elderId, s);
  }

  // ── 站內紀錄（舊有 JSON 欄位）+ 線上彙整 ──────────────────
  // 合併所有有分數的資料供站點分析
  const allScores: number[] = [];
  for (const elder of elders) {
    const manualRecords = normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales);
    for (const r of manualRecords) allScores.push(r.score);
  }
  for (const s of submittedSurveys) {
    if (s.totalScore !== null) allScores.push(s.totalScore);
  }

  // ── 長者卡片資料 ──────────────────────────────────────────
  const items = elders
    .map((elder) => {
      const records = normalizeCaregiverBurdenScaleRecords(elder.caregiverBurdenScales);
      const latestManual = records[0] || null;
      const latestOnline = latestOnlineByElder.get(elder.id) || null;

      // 取最新分數（比較日期）
      const latestRecord =
        latestManual && latestOnline
          ? new Date(latestManual.assessedAt) > new Date(latestOnline.submittedAt!)
            ? { date: latestManual.assessedAt, score: latestManual.score, source: '手動' }
            : { date: latestOnline.submittedAt!.toISOString().slice(0, 10), score: latestOnline.totalScore!, source: '線上' }
          : latestManual
          ? { date: latestManual.assessedAt, score: latestManual.score, source: '手動' }
          : latestOnline
          ? { date: latestOnline.submittedAt!.toISOString().slice(0, 10), score: latestOnline.totalScore!, source: '線上' }
          : null;

      const level = latestRecord ? calcBurdenLevel(latestRecord.score) : null;
      const pendingCount = pendingSurveys.filter((s) => s.elderId === elder.id).length;

      return {
        hasRecord: !!latestRecord,
        name: elder.name,
        element: (
          <div key={elder.id} className="rounded-xl border border-orange-100 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-gray-800">{elder.name}</span>
                {elder.caseNumber && (
                  <span className="ml-2 text-xs text-gray-400">{elder.caseNumber}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {level && (
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${burdenLevelBadgeClass(level.color)}`}>
                    {level.level}
                  </span>
                )}
                {!latestRecord && (
                  <span className="rounded-full border border-gray-200 bg-gray-100 px-2 py-0.5 text-xs text-gray-500">
                    尚未填寫
                  </span>
                )}
              </div>
            </div>

            {latestRecord && (
              <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-orange-50 p-2">
                  <div className="text-xs text-gray-500">最近日期</div>
                  <div className="text-sm font-semibold text-gray-700">{latestRecord.date}</div>
                </div>
                <div className="rounded-lg bg-orange-50 p-2">
                  <div className="text-xs text-gray-500">總分</div>
                  <div className="text-lg font-bold text-orange-600">{latestRecord.score}</div>
                </div>
                <div className="rounded-lg bg-orange-50 p-2">
                  <div className="text-xs text-gray-500">填寫方式</div>
                  <div className="text-sm font-semibold text-gray-700">
                    {latestRecord.source === '線上' ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3 text-green-600" />
                        線上
                      </span>
                    ) : '手動'}
                  </div>
                </div>
              </div>
            )}

            {pendingCount > 0 && (
              <div className="mb-2 flex items-center gap-1 text-xs text-amber-700">
                <Clock className="h-3.5 w-3.5" />
                有 {pendingCount} 個連結尚未填寫
              </div>
            )}

            <div className="flex items-center gap-2">
              <a
                href={`/${siteId}/elders/${elder.id}`}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                前往填寫（手動）
              </a>
              <GenerateLinkButton
                siteId={siteId}
                elderId={elder.id}
                elderName={elder.name}
              />
            </div>
          </div>
        ),
      };
    })
    .sort((a, b) => Number(a.hasRecord) - Number(b.hasRecord) || a.name.localeCompare(b.name));
  const paginatedItems = paginateItems(items, requestedPage, 10);

  // ── 據點分析 ──────────────────────────────────────────────
  const avg = allScores.length > 0
    ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length)
    : null;
  const mild = allScores.filter((s) => s <= 20).length;
  const mildMod = allScores.filter((s) => s > 20 && s <= 40).length;
  const modSevere = allScores.filter((s) => s > 40 && s <= 60).length;
  const severe = allScores.filter((s) => s > 60).length;

  return (
    <ElderTrackingPageShell
      siteId={siteId}
      title="照顧者負荷量表"
      description="ZBI 22 題量表—手動登記或發送線上連結給照顧者填寫；每頁顯示 10 位長者。"
      icon={BarChart3}
      count={elders.length}
    >
      {/* 據點分析區 */}
      {allScores.length > 0 && (
        <div className="mb-6 rounded-xl border border-orange-200 bg-orange-50 p-5">
          <div className="mb-3 flex items-center gap-2 text-orange-900">
            <TrendingUp className="h-4 w-4" />
            <span className="font-semibold">據點分析（共 {allScores.length} 筆）</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg bg-white p-3 text-center shadow-sm">
              <div className="text-xs text-gray-500 mb-1">平均分數</div>
              <div className="text-2xl font-bold text-orange-600">{avg}</div>
              {avg !== null && (
                <div className={`mt-1 text-xs font-medium ${burdenLevelBadgeClass(calcBurdenLevel(avg).color)} rounded-full px-2 py-0.5 inline-block`}>
                  {calcBurdenLevel(avg).level}
                </div>
              )}
            </div>
            <div className="rounded-lg bg-green-50 p-3 text-center shadow-sm border border-green-200">
              <div className="text-xs text-green-700 mb-1">輕度（0–20）</div>
              <div className="text-2xl font-bold text-green-700">{mild}</div>
              <div className="text-xs text-green-600">人</div>
            </div>
            <div className="rounded-lg bg-yellow-50 p-3 text-center shadow-sm border border-yellow-200">
              <div className="text-xs text-yellow-700 mb-1">輕中度（21–40）</div>
              <div className="text-2xl font-bold text-yellow-700">{mildMod}</div>
              <div className="text-xs text-yellow-600">人</div>
            </div>
            <div className="rounded-lg bg-orange-50 p-3 text-center shadow-sm border border-orange-200">
              <div className="text-xs text-orange-700 mb-1">中重度（41–60）</div>
              <div className="text-2xl font-bold text-orange-700">{modSevere}</div>
              <div className="text-xs text-orange-600">人</div>
            </div>
            <div className="rounded-lg bg-red-50 p-3 text-center shadow-sm border border-red-200">
              <div className="text-xs text-red-700 mb-1">重度（61–88）</div>
              <div className="text-2xl font-bold text-red-700">{severe}</div>
              <div className="text-xs text-red-600">人</div>
            </div>
          </div>
          {(modSevere > 0 || severe > 0) && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              ⚠️ 有 <strong>{modSevere + severe}</strong> 位照顧者達中重度以上負擔，建議安排個別關懷或喘息服務評估。
            </div>
          )}
        </div>
      )}

      {/* 已提交的線上量表清單 */}
      {submittedSurveys.length > 0 && (
        <details className="mb-6 rounded-xl border border-green-200 bg-green-50 p-4">
          <summary className="cursor-pointer font-semibold text-green-800 text-sm">
            ✅ 線上已提交量表（{submittedSurveys.length} 筆）
          </summary>
          <div className="mt-3 space-y-2">
            {submittedSurveys.map((s) => {
              const level = s.totalScore !== null ? calcBurdenLevel(s.totalScore) : null;
              return (
                <div key={s.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-sm shadow-sm">
                  <div>
                    <span className="font-medium">{s.elderName}</span>
                    <span className="ml-2 text-xs text-gray-400">
                      {s.submittedAt?.toLocaleDateString('zh-TW')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-orange-600">{s.totalScore} 分</span>
                    {level && (
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${burdenLevelBadgeClass(level.color)}`}>
                        {level.level}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}

      {items.length === 0 ? (
        <EmptyTrackingState message="目前沒有長者資料，請先建立長者名單。" />
      ) : (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">
            顯示第 {(paginatedItems.page - 1) * 10 + 1}–{Math.min(paginatedItems.page * 10, items.length)} 位，共 {items.length} 位
          </div>
          {paginatedItems.items.map((item) => item.element)}
          <Pagination
            pathname={`/${siteId}/elders/caregiver-burden-scales`}
            params={{}}
            page={paginatedItems.page}
            totalPages={paginatedItems.totalPages}
          />
        </div>
      )}
    </ElderTrackingPageShell>
  );
}
