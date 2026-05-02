'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { FileSignature, Search, SlidersHorizontal } from 'lucide-react';
import { formatCurrency, getWelfareStatusLabel } from '@/lib/transport-billing';
import { getCertificateReminder } from '@/lib/elder-support';

export type ElderListItem = {
  id: string;
  name: string;
  gender: string | null;
  caseNumber: string | null;
  intakeDate: string | null;
  diagnosisDate: string | null;
  cdrLevel: string | null;
  cmsLevel: string | null;
  siteAssessment: string | null;
  welfareStatus: string | null;
  bd03Quota: number | null;
  staticInterests: string[];
  dynamicInterests: string[];
  caseSource: string | null;
  followUpHospital: string | null;
  isSelfFunded: boolean;
  isForeign: boolean;
  isLivingAlone: boolean;
  latestNpiqDate: string | null;
  latestNpiqScore: number | null;
  latestCertificateDate: string | null;
  latestSatisfactionDate: string | null;
  latestCaregiverBurdenDate: string | null;
};

type FilterValue = 'all' | 'selfFunded' | 'foreign' | 'bd03' | 'welfare';

export function ElderList({ siteId, elders }: { siteId: string; elders: ElderListItem[] }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterValue>('all');

  const visibleElders = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return elders.filter((elder) => {
      const matchesFilter =
        filter === 'all' ||
        (filter === 'selfFunded' && elder.isSelfFunded) ||
        (filter === 'foreign' && elder.isForeign) ||
        (filter === 'bd03' && elder.bd03Quota !== null) ||
        (filter === 'welfare' && !!elder.welfareStatus);
      if (!matchesFilter) return false;
      if (!normalizedQuery) return true;
        const haystack = [
          elder.name,
          elder.caseNumber,
          elder.intakeDate,
          elder.diagnosisDate,
          elder.gender,
          elder.cdrLevel ? `CDR ${elder.cdrLevel}` : null,
          elder.cmsLevel ? `CMS ${elder.cmsLevel}` : null,
          elder.siteAssessment ? `據點評估 ${elder.siteAssessment}` : null,
          elder.welfareStatus ? getWelfareStatusLabel(elder.welfareStatus) : null,
          elder.latestNpiqDate,
          elder.latestNpiqScore !== null ? `NPIQ ${elder.latestNpiqScore}` : null,
          elder.latestCertificateDate,
          elder.latestSatisfactionDate,
          elder.latestCaregiverBurdenDate,
          elder.isLivingAlone ? '獨居' : null,
          ...elder.staticInterests,
          ...elder.dynamicInterests,
          elder.caseSource,
          elder.followUpHospital,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [elders, filter, query]);

  if (elders.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      <div className="sticky top-[62px] z-20 rounded-xl border border-gray-100 bg-white/95 p-3 shadow-sm backdrop-blur">
        <div className="grid gap-2 md:grid-cols-[1fr_auto]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="搜尋姓名、身份別、來源、醫院..."
              aria-label="搜尋長者"
              className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </label>
          <label className="relative block min-w-[11rem]">
            <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <select
              value={filter}
              onChange={(event) => setFilter(event.currentTarget.value as FilterValue)}
              aria-label="篩選長者"
              className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm"
            >
              <option value="all">全部長者</option>
              <option value="bd03">已設定 BD03</option>
              <option value="welfare">已設定身份別</option>
              <option value="selfFunded">自費長者</option>
              <option value="foreign">外籍照顧者</option>
            </select>
          </label>
        </div>
        <div className="mt-2 text-xs text-gray-500">
          顯示 {visibleElders.length} / {elders.length} 位；所有長者皆已載入，可用搜尋快速定位。
        </div>
      </div>

      {visibleElders.length === 0 ? (
        <div className="rounded-xl bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
          找不到符合條件的長者
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visibleElders.map((elder) => (
            <ElderCard key={elder.id} siteId={siteId} elder={elder} />
          ))}
        </div>
      )}
    </div>
  );
}

function ElderCard({ siteId, elder }: { siteId: string; elder: ElderListItem }) {
  const certificateReminder = elder.latestCertificateDate
    ? getCertificateReminder(elder.latestCertificateDate)
    : null;

  return (
    <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
      <Link
        href={`/${siteId}/elders/${elder.id}`}
        className="block p-4 focus-visible:ring-2 focus-visible:ring-emerald-500/30"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-base font-semibold text-gray-800">{elder.name}</div>
            {(elder.caseNumber || elder.intakeDate) && (
              <div className="mt-1 flex flex-wrap gap-2 text-xs text-gray-500">
                {elder.caseNumber ? <span>編號：{elder.caseNumber}</span> : null}
                {elder.intakeDate ? <span>收案：{elder.intakeDate}</span> : null}
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {elder.gender ? <Badge>{elder.gender}</Badge> : null}
              {elder.cdrLevel ? <Badge>CDR {elder.cdrLevel}</Badge> : null}
              {elder.cmsLevel ? <Badge>CMS {elder.cmsLevel}</Badge> : null}
              {elder.siteAssessment ? <Badge tone="violet">據點評估 {elder.siteAssessment}</Badge> : null}
              {elder.welfareStatus ? (
                <Badge tone="indigo">{getWelfareStatusLabel(elder.welfareStatus)}</Badge>
              ) : null}
              {elder.bd03Quota !== null ? (
                <Badge tone="emerald">BD03 {formatCurrency(elder.bd03Quota)}</Badge>
              ) : null}
              {elder.isLivingAlone ? <Badge tone="rose">獨居</Badge> : null}
              {elder.isSelfFunded ? <Badge tone="amber">自費</Badge> : null}
              {elder.isForeign ? <Badge tone="sky">外籍</Badge> : null}
              {certificateReminder?.isExpired ? <Badge tone="red">診斷書逾期</Badge> : null}
              {!certificateReminder?.isExpired && certificateReminder?.isDueSoon ? (
                <Badge tone="amber">診斷書快到期</Badge>
              ) : null}
            </div>
          </div>
          <span className="text-2xl leading-none text-gray-300">›</span>
        </div>

        {(elder.caseSource || elder.followUpHospital || elder.diagnosisDate) && (
          <div className="mt-3 grid gap-1 text-xs text-gray-500">
            {elder.caseSource ? <div className="truncate">來源：{elder.caseSource}</div> : null}
            {elder.followUpHospital ? <div className="truncate">回診：{elder.followUpHospital}</div> : null}
            {elder.diagnosisDate ? <div>確診：{elder.diagnosisDate}</div> : null}
          </div>
        )}

        {(elder.latestNpiqDate ||
          elder.latestCertificateDate ||
          elder.latestSatisfactionDate ||
          elder.latestCaregiverBurdenDate) && (
          <div className="mt-3 grid gap-1 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
            {elder.latestNpiqDate ? (
              <div>
                最新 NPIQ：{elder.latestNpiqDate}
                {elder.latestNpiqScore !== null ? `／${elder.latestNpiqScore} 分` : ''}
              </div>
            ) : null}
            {elder.latestCertificateDate ? (
              <div>
                最新診斷書：{elder.latestCertificateDate}
                {certificateReminder ? `｜到期 ${certificateReminder.expiresDate}｜${certificateReminder.label}` : ''}
              </div>
            ) : null}
            {elder.latestSatisfactionDate ? <div>最新滿意度調查：{elder.latestSatisfactionDate}</div> : null}
            {elder.latestCaregiverBurdenDate ? (
              <div>最新照顧者負荷量表：{elder.latestCaregiverBurdenDate}</div>
            ) : null}
          </div>
        )}

        {(elder.staticInterests.length > 0 || elder.dynamicInterests.length > 0) && (
          <div className="mt-3 space-y-1 text-xs text-gray-500">
            {elder.staticInterests.length > 0 ? (
              <div className="line-clamp-1">靜態：{elder.staticInterests.join('、')}</div>
            ) : null}
            {elder.dynamicInterests.length > 0 ? (
              <div className="line-clamp-1">動態：{elder.dynamicInterests.join('、')}</div>
            ) : null}
          </div>
        )}
      </Link>

      <div className="grid grid-cols-2 gap-2 border-t border-gray-100 bg-gray-50/80 p-3">
        <Link
          href={`/${siteId}/elders/${elder.id}`}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-center text-xs font-medium text-gray-700 hover:bg-gray-100"
        >
          查看資料
        </Link>
        <Link
          href={`/${siteId}/elders/${elder.id}/service-application`}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
        >
          <FileSignature className="h-3.5 w-3.5" />
          服務申請表
        </Link>
      </div>
    </div>
  );
}

function Badge({
  children,
  tone = 'gray',
}: {
  children: ReactNode;
  tone?: 'gray' | 'indigo' | 'emerald' | 'amber' | 'sky' | 'violet' | 'rose' | 'red';
}) {
  const className = {
    gray: 'bg-gray-100 text-gray-600',
    indigo: 'bg-indigo-50 text-indigo-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    sky: 'bg-sky-50 text-sky-700',
    violet: 'bg-violet-50 text-violet-700',
    rose: 'bg-rose-50 text-rose-700',
    red: 'bg-red-50 text-red-700',
  }[tone];
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${className}`}>{children}</span>;
}
