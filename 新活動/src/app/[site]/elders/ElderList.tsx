import Link from 'next/link';
import type { ReactNode } from 'react';
import { FileSignature, FileSpreadsheet } from 'lucide-react';
import { buildAssessmentScalesHref } from '@/lib/assessment-links';
import { REQUIRED_SIGNED_DOCUMENT_TITLES_TEXT } from '@/lib/elder-signed-documents';
import { formatCurrency, getWelfareStatusLabel } from '@/lib/transport-billing';

export type ElderListItem = {
  id: string;
  name: string;
  gender: string | null;
  caseNumber: string | null;
  intakeDate: string | null;
  diagnosisDate: string | null;
  welfareStatus: string | null;
  bd03Quota: number | null;
  staticInterests: string[];
  dynamicInterests: string[];
  caseSource: string | null;
  followUpHospital: string | null;
  isSelfFunded: boolean;
  isForeign: boolean;
  isLivingAlone: boolean;
  emergencyName: string | null;
  emergencyPhone: string | null;
  emergencyRelation: string | null;
  hasFeeOverride: boolean;
  hasLineBinding: boolean;
  latestCdrLevel: string | null;
  latestCdrDate: string | null;
  latestAdlScore: number | null;
  latestAdlDate: string | null;
  latestIadlScore: number | null;
  latestIadlDate: string | null;
  hasSignedServiceApplication: boolean;
  signedServiceApplicationDate: string | null;
};

function displayText(value: string | null | undefined) {
  const text = String(value || '').trim();
  if (!text || text === '[object Object]') return null;
  if (/^[\[{]/.test(text)) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed === 'string') return parsed.trim() || null;
      if (parsed && typeof parsed === 'object') {
        const flattened = Object.values(parsed)
          .flatMap((item) => (typeof item === 'string' ? [item.trim()] : []))
          .filter(Boolean)
          .join(' / ');
        return flattened || null;
      }
      return null;
    } catch {
      return null;
    }
  }
  return text;
}

export function ElderList({ siteId, elders }: { siteId: string; elders: ElderListItem[] }) {
  if (elders.length === 0) {
    return null;
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {elders.map((elder) => (
        <ElderCard key={elder.id} siteId={siteId} elder={elder} />
      ))}
    </div>
  );
}

function ElderCard({ siteId, elder }: { siteId: string; elder: ElderListItem }) {
  return (
    <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-md">
      <Link
        href={`/${siteId}/elders/${elder.id}`}
        className="block p-4 focus-visible:ring-2 focus-visible:ring-emerald-500/30"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-xl font-semibold text-gray-800">{displayText(elder.name) || '未命名長者'}</div>
            {(elder.caseNumber || elder.intakeDate) && (
              <div className="mt-1 flex flex-wrap gap-2 text-sm text-gray-500">
                {displayText(elder.caseNumber) ? <span>編號：{displayText(elder.caseNumber)}</span> : null}
                {displayText(elder.intakeDate) ? <span>收案：{displayText(elder.intakeDate)}</span> : null}
              </div>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {elder.gender ? <Badge>{elder.gender}</Badge> : null}
              {elder.welfareStatus ? (
                <Badge tone="indigo">{getWelfareStatusLabel(elder.welfareStatus)}</Badge>
              ) : null}
              {elder.bd03Quota !== null ? (
                <Badge tone="emerald">BD03 {formatCurrency(elder.bd03Quota)}</Badge>
              ) : null}
              {elder.isLivingAlone ? <Badge tone="rose">獨居</Badge> : null}
              {elder.isSelfFunded ? <Badge tone="amber">自費</Badge> : null}
              {elder.isForeign ? <Badge tone="sky">外籍</Badge> : null}
              {elder.hasLineBinding ? <Badge tone="violet">LINE 已綁定</Badge> : null}
              {elder.hasFeeOverride ? <Badge tone="indigo">個別費率</Badge> : null}
              {elder.hasSignedServiceApplication ? (
                <Badge tone="emerald">已匯出簽名 PDF</Badge>
              ) : (
                <Badge tone="red">待家屬簽名</Badge>
              )}
            </div>
          </div>
          <span className="text-2xl leading-none text-gray-300">›</span>
        </div>

        {(displayText(elder.caseSource) || displayText(elder.followUpHospital) || displayText(elder.diagnosisDate)) && (
          <div className="mt-3 grid gap-1.5 text-sm text-gray-600">
            {displayText(elder.caseSource) ? <div className="truncate">來源：{displayText(elder.caseSource)}</div> : null}
            {displayText(elder.followUpHospital) ? <div className="truncate">回診：{displayText(elder.followUpHospital)}</div> : null}
            {displayText(elder.diagnosisDate) ? <div>確診：{displayText(elder.diagnosisDate)}</div> : null}
          </div>
        )}

        <div className="mt-3 rounded-lg border border-sky-100 bg-sky-50/70 px-3 py-3 text-sm text-sky-900">
          <div className="font-medium">最新評估摘要</div>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
            <span>CDR：{formatAssessmentValue(elder.latestCdrLevel, elder.latestCdrDate)}</span>
            <span>ADL：{formatAssessmentValue(elder.latestAdlScore, elder.latestAdlDate)}</span>
            <span>IADL：{formatAssessmentValue(elder.latestIadlScore, elder.latestIadlDate)}</span>
          </div>
        </div>

        <div className="mt-3 grid gap-1 rounded-lg bg-gray-50 px-3 py-3 text-sm text-gray-700">
          <div className="grid gap-1.5 sm:grid-cols-2">
            <span>
              緊急聯絡人：
              {displayText(elder.emergencyName)
                ? `${displayText(elder.emergencyName)}${displayText(elder.emergencyRelation) ? `（${displayText(elder.emergencyRelation)}）` : ''}`
                : '未填寫'}
            </span>
            <span>聯絡電話：{displayText(elder.emergencyPhone) || '未填寫'}</span>
            <span>LINE 通知：{elder.hasLineBinding ? '已綁定' : '未綁定'}</span>
            <span>收費設定：{elder.hasFeeOverride ? '已設個別費率' : '使用據點預設'}</span>
            <span>必簽文件：{REQUIRED_SIGNED_DOCUMENT_TITLES_TEXT}</span>
            <span>簽名狀態：{elder.hasSignedServiceApplication ? `已完成（${elder.signedServiceApplicationDate}）` : '尚未完成'}</span>
          </div>
        </div>

        {(elder.staticInterests.length > 0 || elder.dynamicInterests.length > 0) && (
          <div className="mt-3 space-y-1.5 text-sm text-gray-600">
            {elder.staticInterests.length > 0 ? (
              <div className="line-clamp-1">靜態：{elder.staticInterests.join('、')}</div>
            ) : null}
            {elder.dynamicInterests.length > 0 ? (
              <div className="line-clamp-1">動態：{elder.dynamicInterests.join('、')}</div>
            ) : null}
          </div>
        )}
      </Link>

      <div className="grid gap-2 border-t border-gray-100 bg-gray-50/80 p-3 sm:grid-cols-3">
        <Link
          href={`/${siteId}/elders/${elder.id}`}
          className="flex min-h-12 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 py-3 text-center text-sm font-semibold text-gray-700 hover:bg-gray-100"
        >
          查看 / 編輯基本資料
        </Link>
        <Link
          href={buildAssessmentScalesHref(siteId, { elderId: elder.id, edit: true })}
          className="inline-flex min-h-12 items-center justify-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-3 text-sm font-semibold text-sky-700 hover:bg-sky-100"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          CDR / ADL / IADL
        </Link>
        <Link
          href={`/${siteId}/elders/${elder.id}/service-application`}
          className="inline-flex min-h-12 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <FileSignature className="h-3.5 w-3.5" />
          家屬簽名 / PDF
        </Link>
      </div>
    </div>
  );
}

function formatAssessmentValue(value: string | number | null, date: string | null) {
  if (value === null || value === '') return '尚未填寫';
  return date ? `${value}（${date}）` : String(value);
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
  return <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>{children}</span>;
}
