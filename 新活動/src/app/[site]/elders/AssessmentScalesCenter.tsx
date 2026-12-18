'use client';

import Link from 'next/link';
import { Component, useMemo, useState, type ErrorInfo, type ReactNode } from 'react';
import { ChevronRight, Printer, RotateCcw, Search } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';
import { buildAssessmentScalesHref } from '@/lib/assessment-links';
import { paginateItems } from '@/lib/pagination';
import { getCertificateReminder } from '@/lib/elder-support';
import type {
  AdlAssessmentRecord,
  CdrAssessmentRecord,
  IadlAssessmentRecord,
  SiteAssessmentRecord,
} from '@/lib/elder-assessment';
import type {
  CareVisitRecord,
  CaregiverBurdenScaleRecord,
  SatisfactionSurveyRecord,
} from '@/lib/elder-care';
import { CareVisitFields, ElderCareFields } from './ElderCareFields';
import { ElderAssessmentHistoryFields } from './ElderAssessmentHistoryFields';
import { useLocalDraftState } from './assessment-draft';
import { DraftNotice } from './DraftNotice';
import type { AssessmentSectionName } from './assessment-sections';
import { canonCertificate, canonNpiq } from '@/lib/elder-history-sync';
import { ElderFormWrapper } from './ElderFormWrapper';
import { ElderHistoryFields } from './ElderHistoryFields';

type AssessmentTab = 'overview' | 'npiq' | 'site' | 'certificate' | 'feedback';
export type AssessmentFocus = 'npiq' | 'cdr' | 'site' | 'adl' | 'iadl' | 'certificate' | 'careVisit' | 'satisfaction' | 'caregiverBurden' | 'levelAlert';

type DatedScoreRecord = {
  /** 資料表紀錄 id（NPI 才有），儲存時用來逐筆更新。 */
  id?: string;
  assessedAt: string;
  score: number;
  note: string;
  /** 照顧者負荷量表才有：人工登錄或家屬線上填寫。 */
  source?: 'manual' | 'online';
};

type DatedLevelRecord = {
  assessedAt: string;
  value: string;
  note: string;
};

type DatedNoteRecord = {
  /** 資料表紀錄 id（診斷書才有），儲存時用來逐筆更新。 */
  id?: string;
  assessedAt: string;
  note: string;
};

type EditorStatusItem = {
  id: string;
  label: string;
  status: string;
  tone: Tone;
};

type AssessmentQuickFilter = 'tracked' | 'missingCore' | 'certificateAttention' | 'highBurden' | 'feedback';

type AssessmentSummaryItem = {
  key: AssessmentQuickFilter;
  label: string;
  value: string;
  tone: Tone;
  activeDescription: string;
};

const ELDERS_PER_PAGE = 10;

export type DeletedAssessmentRecordSummary = {
  recordType: 'careVisit' | 'satisfaction' | 'caregiverBurden' | 'cdr' | 'siteAssessment' | 'adl' | 'iadl';
  recordId: string;
  label: string;
  assessedAt: string;
  note: string;
  deletedAt: string;
  deletedByName: string;
  deleteReason: string;
};

export type AssessmentCenterItem = {
  id: string;
  name: string;
  caseNumber: string | null;
  cmsLevel: string | null;
  diagnosisDate: string | null;
  npiqHistory: DatedScoreRecord[];
  cdrHistory: DatedLevelRecord[];
  siteHistory: DatedLevelRecord[];
  adlHistory: DatedScoreRecord[];
  iadlHistory: DatedScoreRecord[];
  certificateHistory: DatedNoteRecord[];
  careVisitHistory: DatedNoteRecord[];
  satisfactionHistory: DatedScoreRecord[];
  caregiverBurdenHistory: DatedScoreRecord[];
  cdrAssessments: CdrAssessmentRecord[];
  siteAssessments: SiteAssessmentRecord[];
  adlAssessments: AdlAssessmentRecord[];
  iadlAssessments: IadlAssessmentRecord[];
  careVisitRecords: CareVisitRecord[];
  satisfactionSurveys: SatisfactionSurveyRecord[];
  caregiverBurdenScales: CaregiverBurdenScaleRecord[];
  deletedRecords: DeletedAssessmentRecordSummary[];
  legacyCdrLevel: string | null;
  legacySiteAssessment: string | null;
  assessmentAlerts: string[];
};

const TABS: Array<{ id: AssessmentTab; label: string; description: string }> = [
  { id: 'overview', label: '總覽', description: '快速查看追蹤完成度與最新結果' },
  { id: 'npiq', label: 'NPI', description: '查看症狀評估分數、日期與歷程' },
  { id: 'site', label: 'CDR / 據點', description: '查看目前 CDR、CMS 與據點評估' },
  { id: 'certificate', label: '診斷書 / 訪視', description: '追蹤診斷書日期與關懷訪視紀錄' },
  { id: 'feedback', label: '滿意度 / 負荷', description: '查看家屬回饋與照顧者負荷變化' },
];

export function AssessmentScalesCenter({
  siteId,
  elders,
  updateTrackingAction,
  restoreRecordAction,
  isSuperAdmin,
  focusedElderId,
  focusedItem,
  shouldOpenEditor,
}: {
  siteId: string;
  elders: AssessmentCenterItem[];
  updateTrackingAction: (elderId: string, formData: FormData) => Promise<void | { errorMessage?: string }>;
  restoreRecordAction: (elderId: string, formData: FormData) => Promise<void>;
  isSuperAdmin: boolean;
  focusedElderId: string | null;
  focusedItem: AssessmentFocus | null;
  shouldOpenEditor: boolean;
}) {
  const focusedElder = focusedElderId ? elders.find((elder) => elder.id === focusedElderId) : null;
  const focusStateKey = `${focusedElderId || 'all'}:${focusedItem || 'overview'}`;
  const queryStateKey = focusedElderId || 'all';
  const filterStateKey = focusStateKey;
  const [activeTabState, setActiveTabState] = useState<{ key: string; value: AssessmentTab }>(() => ({
    key: focusStateKey,
    value: tabForFocus(focusedItem),
  }));
  const [queryState, setQueryState] = useState<{ key: string; value: string }>(() => ({
    key: queryStateKey,
    value: focusedElder?.name || '',
  }));
  const [quickFilterState, setQuickFilterState] = useState<{ key: string; value: AssessmentQuickFilter | null }>(() => ({
    key: filterStateKey,
    value: null,
  }));
  const activeTab = activeTabState.key === focusStateKey ? activeTabState.value : tabForFocus(focusedItem);
  const query = queryState.key === queryStateKey ? queryState.value : focusedElder?.name || '';
  const activeQuickFilter = quickFilterState.key === filterStateKey ? quickFilterState.value : null;

  const queryFilteredElders = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return elders.filter((elder) => {
      if (!normalizedQuery) return true;
      const haystack = [
        elder.name,
        elder.caseNumber,
        elder.cmsLevel ? `CMS ${elder.cmsLevel}` : null,
        elder.legacyCdrLevel ? `CDR ${elder.legacyCdrLevel}` : null,
        elder.legacySiteAssessment ? `據點評估 ${elder.legacySiteAssessment}` : null,
        ...elder.assessmentAlerts,
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [elders, query]);

  const visibleElders = useMemo(
    () => queryFilteredElders.filter((elder) => matchesQuickFilter(elder, activeQuickFilter)),
    [activeQuickFilter, queryFilteredElders]
  );
  const pageStateKey = `${query}:${activeQuickFilter || 'all'}`;
  const [pageState, setPageState] = useState({ key: pageStateKey, value: 1 });
  const requestedPage = pageState.key === pageStateKey ? pageState.value : 1;
  const paginatedElders = paginateItems(visibleElders, requestedPage, ELDERS_PER_PAGE);

  const summary = useMemo(() => {
    const trackedCount = queryFilteredElders.filter(hasTrackingData).length;
    const missingCoreCount = queryFilteredElders.filter(needsCoreAssessment).length;
    const certificateAttentionCount = queryFilteredElders.filter(needsCertificateAttention).length;
    const highBurdenCount = queryFilteredElders.filter(isHighBurdenCase).length;
    const feedbackCount = queryFilteredElders.filter(hasFamilyFeedback).length;

    return [
      {
        key: 'tracked',
        label: '已有追蹤資料',
        value: `${trackedCount} / ${queryFilteredElders.length}`,
        tone: 'emerald' as Tone,
        activeDescription: '下方只顯示已有追蹤資料的長者',
      },
      {
        key: 'missingCore',
        label: '待補核心量表',
        value: `${missingCoreCount} 位`,
        tone: 'amber' as Tone,
        activeDescription: '下方只顯示 NPI、CDR 或據點評估待補的長者',
      },
      {
        key: 'certificateAttention',
        label: '診斷書待補 / 到期',
        value: `${certificateAttentionCount} 位`,
        tone: 'red' as Tone,
        activeDescription: '下方只顯示診斷書缺漏、快到期或逾期的長者',
      },
      {
        key: 'highBurden',
        label: '高負荷個案',
        value: `${highBurdenCount} 位`,
        tone: 'violet' as Tone,
        activeDescription: '下方只顯示照顧者負荷達高負荷的長者',
      },
      {
        key: 'feedback',
        label: '已有家屬回饋',
        value: `${feedbackCount} 位`,
        tone: 'sky' as Tone,
        activeDescription: '下方只顯示已有滿意度或照顧者負荷紀錄的長者',
      },
    ] satisfies AssessmentSummaryItem[];
  }, [queryFilteredElders]);
  const activeSummaryItem = summary.find((item) => item.key === activeQuickFilter) || null;

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-emerald-100 bg-emerald-50/80 p-4 text-sm text-emerald-900">
        <div className="font-semibold">使用分工</div>
        <p className="mt-1 text-emerald-800">
          長者名單以收案主檔、工作史、動靜態興趣與收費設定為主；這裡則集中放定期需要更新的診斷書、量表與回饋資料。
        </p>
      </div>

      <div className="sticky top-4 z-20 rounded-3xl border border-emerald-200 bg-white/95 p-4 shadow-sm backdrop-blur">
        <label className="relative mb-4 block">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQueryState({ key: queryStateKey, value: event.currentTarget.value })}
            placeholder="搜尋長者姓名、編號或待補項目"
            className="w-full rounded-2xl border border-gray-300 py-3 pl-12 pr-4 text-base"
          />
        </label>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {summary.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() =>
                setQuickFilterState({
                  key: filterStateKey,
                  value: activeQuickFilter === item.key ? null : item.key,
                })
              }
              className={`rounded-2xl border px-4 py-3 text-left transition hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-300 ${
                activeQuickFilter === item.key ? `ring-2 ring-offset-2 ${activePanelToneClass(item.tone)}` : panelToneClass(item.tone)
              }`}
              aria-pressed={activeQuickFilter === item.key}
            >
              <div className="text-sm font-medium">{item.label}</div>
              <div className="mt-1 text-2xl font-bold">{item.value}</div>
              <div className="mt-2 text-xs font-medium opacity-80">
                {activeQuickFilter === item.key ? '已篩選，再按一次取消' : '點一下看名單'}
              </div>
            </button>
          ))}
        </div>
        {activeSummaryItem ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <span>
              已篩選「{activeSummaryItem.label}」：{activeSummaryItem.activeDescription}，共 {visibleElders.length} 位。
            </span>
            <button
              type="button"
              onClick={() => setQuickFilterState({ key: filterStateKey, value: null })}
              className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
            >
              顯示全部
            </button>
          </div>
        ) : null}
        <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-5">
          {TABS.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTabState({ key: focusStateKey, value: tab.id })}
                className={`rounded-2xl border px-4 py-4 text-left transition ${
                  isActive
                    ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                }`}
              >
                <div className="text-base font-semibold">{tab.label}</div>
                <div className={`mt-1 text-sm ${isActive ? 'text-emerald-50' : 'text-emerald-800'}`}>
                  {tab.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {visibleElders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white px-4 py-10 text-center text-base text-gray-400 shadow-sm">
          找不到符合條件的長者
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-center text-sm text-gray-500">
            顯示第 {(paginatedElders.page - 1) * ELDERS_PER_PAGE + 1}–{Math.min(paginatedElders.page * ELDERS_PER_PAGE, visibleElders.length)} 位，共 {visibleElders.length} 位
          </div>
          {paginatedElders.items.map((elder) => (
            <AssessmentCard
              key={elder.id}
              siteId={siteId}
              elder={elder}
              activeTab={activeTab}
              updateTrackingAction={updateTrackingAction}
              restoreRecordAction={restoreRecordAction}
              isSuperAdmin={isSuperAdmin}
              focusedItem={focusedElderId === elder.id ? focusedItem : null}
              shouldOpenEditor={shouldOpenEditor && focusedElderId === elder.id}
            />
          ))}
          {paginatedElders.totalPages > 1 ? (
            <nav className="flex items-center justify-center gap-3 pt-2" aria-label="據點評估分頁">
              <button
                type="button"
                disabled={paginatedElders.page === 1}
                onClick={() => setPageState({ key: pageStateKey, value: paginatedElders.page - 1 })}
                className="min-h-11 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                上一頁
              </button>
              <span className="text-sm text-gray-500">
                第 {paginatedElders.page} / {paginatedElders.totalPages} 頁
              </span>
              <button
                type="button"
                disabled={paginatedElders.page === paginatedElders.totalPages}
                onClick={() => setPageState({ key: pageStateKey, value: paginatedElders.page + 1 })}
                className="min-h-11 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                下一頁
              </button>
            </nav>
          ) : null}
        </div>
      )}
    </div>
  );
}

function AssessmentCard({
  siteId,
  elder,
  activeTab,
  updateTrackingAction,
  restoreRecordAction,
  isSuperAdmin,
  focusedItem,
  shouldOpenEditor,
}: {
  siteId: string;
  elder: AssessmentCenterItem;
  activeTab: AssessmentTab;
  updateTrackingAction: (elderId: string, formData: FormData) => Promise<void | { errorMessage?: string }>;
  restoreRecordAction: (elderId: string, formData: FormData) => Promise<void>;
  isSuperAdmin: boolean;
  focusedItem: AssessmentFocus | null;
  shouldOpenEditor: boolean;
}) {
  const latestNpiq = elder.npiqHistory[0] || null;
  const latestCdr = elder.cdrHistory[0] || null;
  const latestSite = elder.siteHistory[0] || null;
  const latestAdl = elder.adlHistory[0] || null;
  const latestIadl = elder.iadlHistory[0] || null;
  const latestCertificate = elder.certificateHistory[0] || null;
  const latestSatisfaction = elder.satisfactionHistory[0] || null;
  const latestBurden = elder.caregiverBurdenHistory[0] || null;
  const latestCareVisit = elder.careVisitHistory[0] || null;
  const certificateReminder = latestCertificate ? getCertificateReminder(latestCertificate.assessedAt) : null;
  const focusActions = buildFocusActions(elder);
  const draftStorageKeyPrefix = `elder-assessment:${siteId}:${elder.id}`;
  const editorStatusItems: EditorStatusItem[] = [
    {
      id: `assessment-editor-${elder.id}-npiq`,
      label: 'NPI',
      status: latestNpiq ? `${latestNpiq.assessedAt}｜${latestNpiq.score} 分` : '尚未填寫',
      tone: latestNpiq ? 'violet' : 'gray',
    },
    {
      id: `assessment-editor-${elder.id}-npiq`,
      label: '診斷書',
      status: certificateReminder
        ? `${latestCertificate?.assessedAt}｜${certificateReminder.label}`
        : '尚未填寫',
      tone: certificateReminder?.isExpired ? 'red' : certificateReminder?.isDueSoon ? 'amber' : latestCertificate ? 'emerald' : 'gray',
    },
    {
      id: `assessment-editor-${elder.id}-care-visit`,
      label: '關懷訪視',
      status: latestCareVisit ? `${latestCareVisit.assessedAt}｜最近一次` : '尚未填寫',
      tone: latestCareVisit ? 'sky' : 'gray',
    },
    {
      id: `assessment-editor-${elder.id}-feedback`,
      label: '滿意度 / 負荷',
      status:
        latestSatisfaction || latestBurden
          ? `滿意 ${latestSatisfaction?.score ?? '—'}｜負荷 ${latestBurden?.score ?? '—'}`
          : '尚未填寫',
      tone: latestSatisfaction || latestBurden ? 'emerald' : 'gray',
    },
    {
      id: `assessment-editor-${elder.id}-level`,
      label: 'CDR / 據點 / ADL / IADL',
      status: [
        latestCdr ? `CDR ${latestCdr.value}` : null,
        latestSite ? `據點 ${latestSite.value}` : null,
        latestAdl ? `ADL ${latestAdl.score}` : null,
        latestIadl ? `IADL ${latestIadl.score}` : null,
      ]
        .filter(Boolean)
        .join('｜') || '尚未填寫',
      tone: latestCdr || latestSite || latestAdl || latestIadl ? 'sky' : 'gray',
    },
    {
      id: `assessment-editor-${elder.id}-cms`,
      label: 'CMS',
      status: elder.cmsLevel ? `目前 ${elder.cmsLevel}` : '尚未填寫',
      tone: elder.cmsLevel ? 'emerald' : 'gray',
    },
  ];
  const [editorPanelState, setEditorPanelState] = useState(() => ({
    open: shouldOpenEditor,
    hasOpened: shouldOpenEditor,
  }));
  // 每次儲存成功就換一個 key 讓表單重新載入：新增的紀錄才會帶著正式的識別碼、各筆的比對基準也跟著更新。
  // 還沒儲存的其他區塊內容存在本機草稿，重新載入後會接回來。
  const [formEpoch, setFormEpoch] = useState(0);
  const isEditorOpen = shouldOpenEditor || editorPanelState.open;
  const shouldRenderEditor = isEditorOpen || editorPanelState.hasOpened;

  return (
    <section
      id={`elder-${elder.id}`}
      className={`scroll-mt-28 rounded-3xl border bg-white p-5 shadow-sm ${
        focusedItem ? 'border-emerald-300 ring-2 ring-emerald-100' : 'border-gray-100'
      }`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900">{elder.name}</h2>
          <div className="mt-1 text-sm text-gray-500">
            {elder.caseNumber ? `個案編號 ${elder.caseNumber}` : '尚未設定個案編號'}
            {elder.diagnosisDate ? ` ｜ 確診日期 ${elder.diagnosisDate}` : ''}
          </div>
          {focusActions.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {focusActions.map((action) => (
                <AlertBadge
                  key={`${elder.id}-${action.focus}-${action.label}`}
                  href={assessmentFocusHref(siteId, elder.id, action.focus)}
                >
                  {action.label}
                </AlertBadge>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/${siteId}/elders/${elder.id}/care-visits/print`}
            className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-medium text-sky-700 hover:bg-sky-100"
          >
            <Printer className="h-4 w-4" />
            列印關懷訪視
          </Link>
          <Link
            href={`/${siteId}/elders/${elder.id}`}
            className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            查看基本資料
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {focusedItem ? (
        <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <div className="font-semibold">已定位待補項目：{focusLabel(focusedItem)}</div>
          <div className="mt-1">下方已開啟「編輯評估」，可直接補填或更新這位長者的紀錄。</div>
        </div>
      ) : null}

      <section className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
        <button
          type="button"
          aria-expanded={isEditorOpen}
          onClick={() =>
            setEditorPanelState((current) => {
              const nextOpen = !isEditorOpen;
              return {
                open: nextOpen,
                hasOpened: current.hasOpened || nextOpen,
              };
            })
          }
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <div className="text-base font-semibold text-emerald-900">
            編輯評估
            <span className="ml-2 text-sm font-normal text-emerald-700">新增、修改或刪除定期評估與關懷訪視紀錄</span>
          </div>
          <span className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-medium text-emerald-700">
            {isEditorOpen ? '收合' : '展開'}
          </span>
        </button>
        {shouldRenderEditor ? (
          <AssessmentEditorBoundary elderName={elder.name}>
            <div className={isEditorOpen ? 'mt-4' : 'mt-4 hidden'}>
              <ElderFormWrapper
                key={formEpoch}
                action={updateTrackingAction.bind(null, elder.id)}
                draftStorageKeyPrefix={draftStorageKeyPrefix}
                onSaved={() => setFormEpoch((current) => current + 1)}
              >
                <AssessmentEditorGuide items={editorStatusItems} />
                <div className="grid gap-4 xl:grid-cols-2">
                  <div className="space-y-4">
                    <AssessmentEditorSection
                      id={`assessment-editor-${elder.id}-npiq`}
                      title="NPI 與診斷書"
                      description="如果今天只拿到 NPI 或診斷書日期，也可以只填這一區後直接儲存。"
                      saveLabel="儲存 NPI / 診斷書"
                      section="npiq"
                    >
                      <ElderHistoryFields
                        draftStorageKeyPrefix={draftStorageKeyPrefix}
                        initialNpiqEntries={elder.npiqHistory.map((record) => ({
                          rowId: record.id ?? '',
                          base: record.id
                            ? canonNpiq({ date: record.assessedAt, score: record.score, notes: record.note })
                            : '',
                          date: record.assessedAt,
                          score: String(record.score),
                          notes: record.note,
                        }))}
                        initialCertificateEntries={elder.certificateHistory.map((record) => ({
                          rowId: record.id ?? '',
                          base: record.id ? canonCertificate({ date: record.assessedAt, notes: record.note }) : '',
                          date: record.assessedAt,
                          notes: record.note,
                        }))}
                      />
                    </AssessmentEditorSection>
                  </div>
                  <div className="space-y-4">
                    <AssessmentEditorSection
                      id={`assessment-editor-${elder.id}-care-visit`}
                      title="關懷訪視"
                      description="電話訪視或現場關懷完成後，可只新增本區紀錄並立即儲存。"
                      saveLabel="儲存關懷訪視"
                      section="careVisit"
                    >
                      <CareVisitFields
                        draftStorageKeyPrefix={draftStorageKeyPrefix}
                        initialCareVisitRecords={elder.careVisitRecords}
                      />
                    </AssessmentEditorSection>
                    <AssessmentEditorSection
                      id={`assessment-editor-${elder.id}-feedback`}
                      title="滿意度與照顧者負荷"
                      description="家屬回饋和照顧者負荷可分次取得；填完其中一項即可先儲存。"
                      saveLabel="儲存回饋 / 負荷"
                      section="feedback"
                    >
                      <ElderCareFields
                        draftStorageKeyPrefix={draftStorageKeyPrefix}
                        initialSatisfactionSurveys={elder.satisfactionSurveys}
                        initialCaregiverBurdenScales={elder.caregiverBurdenScales}
                        includeCareVisits={false}
                        includeLivingAlone={false}
                      />
                    </AssessmentEditorSection>
                  </div>
                </div>
                <AssessmentEditorSection
                  id={`assessment-editor-${elder.id}-level`}
                  title="CDR、據點評估、ADL、IADL"
                  description="核心量表常在不同時間完成；新增或補完其中一筆後可先按本區儲存。"
                  saveLabel="儲存核心量表"
                  section="level"
                >
                  <ElderAssessmentHistoryFields
                    draftStorageKeyPrefix={draftStorageKeyPrefix}
                    initialCdrAssessments={elder.cdrAssessments}
                    initialSiteAssessments={elder.siteAssessments}
                    initialAdlAssessments={elder.adlAssessments}
                    initialIadlAssessments={elder.iadlAssessments}
                    legacyCdrLevel={elder.legacyCdrLevel}
                    legacySiteAssessment={elder.legacySiteAssessment}
                  />
                </AssessmentEditorSection>
                <AssessmentEditorSection
                  id={`assessment-editor-${elder.id}-cms`}
                  title="CMS 等級"
                  description="CMS 可單獨更新；若只需要補 CMS，不必滑完整個表單。"
                  saveLabel="儲存 CMS"
                  section="cms"
                >
                  <CmsLevelField
                    draftStorageKeyPrefix={draftStorageKeyPrefix}
                    initialCmsLevel={elder.cmsLevel}
                  />
                </AssessmentEditorSection>
                <SubmitButton
                  name="section"
                  value="all"
                  pendingText="儲存評估紀錄中…"
                  className="w-full min-h-12 rounded-xl bg-emerald-600 px-4 py-3 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  儲存評估紀錄
                </SubmitButton>
              </ElderFormWrapper>
            </div>
          </AssessmentEditorBoundary>
        ) : null}
      </section>

      {isSuperAdmin && elder.deletedRecords.length > 0 ? (
        <DeletedRecordsPanel
          elderId={elder.id}
          records={elder.deletedRecords}
          restoreRecordAction={restoreRecordAction}
        />
      ) : null}

      {activeTab === 'overview' ? (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <MetricPanel
              label="NPI"
              value={latestNpiq ? `${latestNpiq.score} 分` : '尚未填寫'}
              subtext={latestNpiq ? latestNpiq.assessedAt : '尚無日期'}
              tone={latestNpiq ? 'violet' : 'gray'}
            />
            <MetricPanel
              label="CDR"
              value={latestCdr?.value || elder.legacyCdrLevel || '尚未填寫'}
              subtext={latestCdr ? latestCdr.assessedAt : elder.legacyCdrLevel ? '舊主檔值，後續請於本頁追蹤' : '尚無日期'}
              tone={latestCdr || elder.legacyCdrLevel ? 'sky' : 'gray'}
            />
            <MetricPanel
              label="據點評估"
              value={displaySiteAssessment(latestSite?.value || elder.legacySiteAssessment)}
              subtext={latestSite ? latestSite.assessedAt : elder.legacySiteAssessment ? '舊主檔值，後續請於本頁追蹤' : '尚無日期'}
              tone={siteAssessmentTone(latestSite?.value || elder.legacySiteAssessment)}
            />
            <MetricPanel
              label="CMS"
              value={elder.cmsLevel || '尚未填寫'}
              subtext={elder.cmsLevel ? '收案主檔值' : '尚無資料'}
              tone="gray"
            />
            <MetricPanel
              label="最新診斷書"
              value={latestCertificate ? latestCertificate.assessedAt : '尚未填寫'}
              subtext={
                certificateReminder
                  ? `到期 ${certificateReminder.expiresDate}｜${certificateReminder.label}`
                  : '尚無資料'
              }
              tone={
                certificateReminder?.isExpired ? 'red' : certificateReminder?.isDueSoon ? 'amber' : latestCertificate ? 'emerald' : 'gray'
              }
            />
            <MetricPanel
              label="家屬回饋 / 負荷"
              value={
                latestSatisfaction || latestBurden
                  ? `滿意 ${latestSatisfaction?.score ?? '—'}｜負荷 ${latestBurden?.score ?? '—'}`
                  : '尚未填寫'
              }
              subtext={latestSatisfaction?.assessedAt || latestBurden?.assessedAt || latestCareVisit?.assessedAt || '尚無日期'}
              tone={latestSatisfaction || latestBurden || latestCareVisit ? 'emerald' : 'gray'}
            />
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <MiniCount label="NPI 歷程" count={elder.npiqHistory.length} />
            <MiniCount label="CDR / 據點" count={elder.cdrHistory.length + elder.siteHistory.length} />
            <MiniCount label="ADL / IADL" count={elder.adlHistory.length + elder.iadlHistory.length} />
            <MiniCount label="診斷書 / 訪視" count={elder.certificateHistory.length + elder.careVisitHistory.length} />
            <MiniCount label="回饋 / 負荷" count={elder.satisfactionHistory.length + elder.caregiverBurdenHistory.length} />
          </div>
        </>
      ) : null}

      {activeTab === 'npiq' ? (
        <HistoryPanel
          title="NPI 評估"
          emptyMessage="尚未填寫 NPI。"
          latestValue={latestNpiq ? `${latestNpiq.score} 分` : '尚未填寫'}
          latestDate={latestNpiq?.assessedAt || '尚無日期'}
          rows={elder.npiqHistory.map((record) => ({
            title: `${record.assessedAt}｜${record.score} 分`,
            note: record.note,
          }))}
          tone="violet"
        />
      ) : null}

      {activeTab === 'site' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <HistoryPanel
            title="CDR"
            emptyMessage={elder.legacyCdrLevel ? `目前系統值為 CDR ${elder.legacyCdrLevel}。` : '尚未填寫 CDR。'}
            latestValue={latestCdr?.value || elder.legacyCdrLevel || '尚未填寫'}
            latestDate={latestCdr?.assessedAt || (elder.legacyCdrLevel ? '舊主檔值，後續請於本頁追蹤' : '尚無日期')}
            rows={elder.cdrHistory.map((record) => ({
              title: `${record.assessedAt}｜CDR ${record.value}`,
              note: record.note,
            }))}
            tone="sky"
          />
          <StaticPanel
            title="CMS"
            value={elder.cmsLevel || '尚未填寫'}
            subtext={elder.cmsLevel ? '收案主檔值' : '請至基本資料補充'}
            tone="gray"
          />
          <HistoryPanel
            title="據點評估"
            emptyMessage={
              elder.legacySiteAssessment
                ? `目前系統值為 ${displaySiteAssessment(elder.legacySiteAssessment)}。`
                : '尚未填寫據點評估。'
            }
            latestValue={displaySiteAssessment(latestSite?.value || elder.legacySiteAssessment)}
            latestDate={latestSite?.assessedAt || (elder.legacySiteAssessment ? '舊主檔值，後續請於本頁追蹤' : '尚無日期')}
            rows={elder.siteHistory.map((record) => ({
              title: `${record.assessedAt}｜${displaySiteAssessment(record.value)}`,
              note: record.note,
            }))}
            tone={siteAssessmentTone(latestSite?.value || elder.legacySiteAssessment)}
          />
          <HistoryPanel
            title="ADL"
            emptyMessage="尚未填寫 ADL。"
            latestValue={latestAdl ? `${latestAdl.score} 分` : '尚未填寫'}
            latestDate={latestAdl?.assessedAt || '尚無日期'}
            rows={elder.adlHistory.map((record) => ({
              title: `${record.assessedAt}｜${record.score} 分`,
              note: record.note,
            }))}
            tone="emerald"
          />
          <HistoryPanel
            title="IADL"
            emptyMessage="尚未填寫 IADL。"
            latestValue={latestIadl ? `${latestIadl.score} 分` : '尚未填寫'}
            latestDate={latestIadl?.assessedAt || '尚無日期'}
            rows={elder.iadlHistory.map((record) => ({
              title: `${record.assessedAt}｜${record.score} 分`,
              note: record.note,
            }))}
            tone="amber"
          />
        </div>
      ) : null}

      {activeTab === 'certificate' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <HistoryPanel
            title="診斷書紀錄"
            emptyMessage="尚未登錄診斷書日期。"
            latestValue={latestCertificate ? latestCertificate.assessedAt : '尚未填寫'}
            latestDate={
              certificateReminder
                ? `到期 ${certificateReminder.expiresDate}｜${certificateReminder.label}`
                : '尚無日期'
            }
            rows={elder.certificateHistory.map((record) => ({
              title: `${record.assessedAt}｜診斷書`,
              note: record.note,
            }))}
            tone={
              certificateReminder?.isExpired ? 'red' : certificateReminder?.isDueSoon ? 'amber' : latestCertificate ? 'emerald' : 'gray'
            }
          />
          <HistoryPanel
            title="關懷訪視"
            action={
              <Link
                href={`/${siteId}/elders/${elder.id}/care-visits/print`}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-sky-700 hover:bg-sky-50"
              >
                <Printer className="h-3.5 w-3.5" />
                列印關懷訪視
              </Link>
            }
            emptyMessage="尚未填寫關懷訪視。"
            latestValue={latestCareVisit ? latestCareVisit.assessedAt : '尚未填寫'}
            latestDate={latestCareVisit ? '最近一次訪視' : '尚無日期'}
            rows={elder.careVisitHistory.map((record) => ({
              title: `${record.assessedAt}｜關懷訪視`,
              note: record.note,
            }))}
            tone="sky"
          />
        </div>
      ) : null}

      {activeTab === 'feedback' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <HistoryPanel
            title="滿意度調查"
            emptyMessage="尚未填寫滿意度調查。"
            latestValue={latestSatisfaction ? `${latestSatisfaction.score} 分` : '尚未填寫'}
            latestDate={latestSatisfaction?.assessedAt || '尚無日期'}
            rows={elder.satisfactionHistory.map((record) => ({
              title: `${record.assessedAt}｜${record.score} 分`,
              note: record.note,
            }))}
            tone="emerald"
          />
          <HistoryPanel
            title="照顧者負荷"
            emptyMessage="尚未填寫照顧者負荷量表。"
            latestValue={latestBurden ? `${latestBurden.score} 分` : '尚未填寫'}
            latestDate={latestBurden?.assessedAt || '尚無日期'}
            rows={elder.caregiverBurdenHistory.map((record) => ({
              title: `${record.assessedAt}｜${record.score} 分${record.source === 'online' ? '｜線上填寫' : ''}`,
              note: record.note,
            }))}
            tone={latestBurden && latestBurden.score >= 41 ? 'red' : latestBurden ? 'amber' : 'gray'}
          />
        </div>
      ) : null}
    </section>
  );
}

type AssessmentEditorBoundaryProps = {
  elderName: string;
  children: ReactNode;
};

type AssessmentEditorBoundaryState = {
  hasError: boolean;
};

class AssessmentEditorBoundary extends Component<AssessmentEditorBoundaryProps, AssessmentEditorBoundaryState> {
  state: AssessmentEditorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AssessmentEditorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Assessment editor crashed', {
      elderName: this.props.elderName,
      error,
      errorInfo,
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900">
          <div className="text-base font-semibold">{this.props.elderName} 的評估編輯區暫時無法載入</div>
          <p className="mt-2 text-sm leading-6">
            系統已阻止整個頁面跳出，請先重新整理後再開啟這位長者的編輯區。剛剛輸入中的內容會保留在這台裝置的本機草稿。
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-3 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100"
          >
            重新開啟編輯區
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

function AssessmentEditorGuide({ items }: { items: EditorStatusItem[] }) {
  return (
    <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-base font-semibold text-emerald-900">分項登打工作台</div>
          <p className="mt-1 text-sm leading-6 text-emerald-800">
            每個評估項目都可分不同時間完成；點選下方項目可快速跳到該區，填完一項就按該區的儲存按鈕。
          </p>
        </div>
        <div className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          本機草稿會分項保留
        </div>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <a
            key={`${item.label}-${item.id}`}
            href={`#${item.id}`}
            className={`rounded-2xl border px-3 py-2 transition hover:-translate-y-0.5 hover:shadow-sm ${panelToneClass(item.tone)}`}
          >
            <div className="text-sm font-semibold">{item.label}</div>
            <div className="mt-1 truncate text-xs opacity-80">{item.status}</div>
          </a>
        ))}
      </div>
    </div>
  );
}

function AssessmentEditorSection({
  id,
  title,
  description,
  saveLabel,
  section,
  children,
}: {
  id: string;
  title: string;
  description: string;
  saveLabel: string;
  /** 這個儲存鈕只會寫入哪個區塊。 */
  section: AssessmentSectionName;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3 rounded-xl bg-gray-50 px-4 py-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          <p className="mt-1 text-sm leading-6 text-gray-600">{description}</p>
        </div>
        <SubmitButton
          name="section"
          value={section}
          pendingText="儲存中…"
          className="inline-flex min-h-10 items-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {saveLabel}
        </SubmitButton>
      </div>
      {children}
    </section>
  );
}

function CmsLevelField({
  initialCmsLevel,
  draftStorageKeyPrefix,
}: {
  initialCmsLevel: string | null;
  draftStorageKeyPrefix?: string;
}) {
  const { state: cmsLevel, notice: cmsNotice, setState: setCmsLevel } = useLocalDraftState(
    draftStorageKeyPrefix ? `${draftStorageKeyPrefix}:cms-level` : null,
    initialCmsLevel ?? ''
  );
  // 開啟編輯區當下的主檔值；儲存時只有改過才寫入，舊畫面才不會把別人剛改的 CMS 蓋回去。
  const [cmsBase] = useState(initialCmsLevel ?? '');

  return (
    <section className="my-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
      <DraftNotice {...cmsNotice} />
      <input type="hidden" name="cmsBase" value={cmsBase} />
      <label className="block">
        <span className="mb-1 block text-sm font-semibold text-slate-800">CMS 等級</span>
        <input
          type="text"
          name="cmsLevel"
          value={cmsLevel}
          onChange={(event) => setCmsLevel(event.currentTarget.value)}
          placeholder="例如：3、4、5"
          className="w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base"
        />
      </label>
      <p className="mt-2 text-xs text-slate-600">此欄位會同步更新長者主檔的 CMS，目前評估總覽也會顯示這個值。</p>
    </section>
  );
}

function MetricPanel({
  label,
  value,
  subtext,
  tone,
}: {
  label: string;
  value: string;
  subtext: string;
  tone: Tone;
}) {
  return (
    <div className={`rounded-2xl border px-4 py-4 ${panelToneClass(tone)}`}>
      <div className="text-sm font-medium">{label}</div>
      <div className="mt-2 text-2xl font-bold">{value}</div>
      <div className="mt-1 text-sm opacity-80">{subtext}</div>
    </div>
  );
}

function StaticPanel({
  title,
  value,
  subtext,
  tone,
}: {
  title: string;
  value: string;
  subtext: string;
  tone: Tone;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
      <div className={`rounded-2xl border px-4 py-4 ${panelToneClass(tone)}`}>
        <div className="text-sm font-medium">{title}</div>
        <div className="mt-2 text-2xl font-bold">{value}</div>
        <div className="mt-1 text-sm opacity-80">{subtext}</div>
      </div>
    </div>
  );
}

function MiniCount({ label, count }: { label: string; count: number }) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50 px-4 py-3">
      <div className="text-sm text-gray-500">{label}</div>
      <div className="mt-1 text-xl font-semibold text-gray-800">{count} 筆</div>
    </div>
  );
}

function DeletedRecordsPanel({
  elderId,
  records,
  restoreRecordAction,
}: {
  elderId: string;
  records: DeletedAssessmentRecordSummary[];
  restoreRecordAction: (elderId: string, formData: FormData) => Promise<void>;
}) {
  return (
    <details className="mb-4 rounded-2xl border border-red-200 bg-red-50/70 p-4">
      <summary className="cursor-pointer list-none text-base font-semibold text-red-900">
        已刪除紀錄
        <span className="ml-2 text-sm font-normal text-red-700">僅超級管理者可見，可審查原因並復原</span>
      </summary>
      <div className="mt-3 space-y-3">
        {records.map((record) => (
          <div key={`${record.recordType}-${record.recordId}`} className="rounded-xl border border-red-100 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-base font-semibold text-gray-900">{record.label}</div>
                <div className="mt-1 text-sm text-gray-600">
                  日期：{record.assessedAt || '—'}｜刪除時間：{record.deletedAt || '—'}｜刪除者：{record.deletedByName || '—'}
                </div>
              </div>
              <form action={restoreRecordAction.bind(null, elderId)}>
                <input type="hidden" name="recordType" value={record.recordType} />
                <input type="hidden" name="recordId" value={record.recordId} />
                <SubmitButton
                  pendingText="復原中…"
                  className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  <RotateCcw className="h-4 w-4" />
                  復原
                </SubmitButton>
              </form>
            </div>
            {record.note ? <div className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{record.note}</div> : null}
            <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              刪除原因：{record.deleteReason || '未記錄'}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

function HistoryPanel({
  title,
  emptyMessage,
  latestValue,
  latestDate,
  rows,
  tone,
  action,
}: {
  title: string;
  emptyMessage: string;
  latestValue: string;
  latestDate: string;
  rows: Array<{ title: string; note: string }>;
  tone: Tone;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4">
      <div className="grid gap-3 md:grid-cols-[220px_1fr]">
        <div className={`rounded-2xl border px-4 py-4 ${panelToneClass(tone)}`}>
          <div className="text-sm font-medium">{title}</div>
          <div className="mt-2 text-2xl font-bold">{latestValue}</div>
          <div className="mt-1 text-sm opacity-80">{latestDate}</div>
          {action ? <div className="mt-3">{action}</div> : null}
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          {rows.length === 0 ? (
            <div className="text-base text-gray-500">{emptyMessage}</div>
          ) : (
            <details className="group" open>
              <summary className="cursor-pointer list-none text-base font-semibold text-gray-800">
                結果歷程（{rows.length} 筆）
              </summary>
              <div className="mt-3 space-y-3">
                {rows.map((row) => (
                  <div key={`${title}-${row.title}`} className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                    <div className="text-base font-semibold text-gray-900">{row.title}</div>
                    {row.note ? <div className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{row.note}</div> : null}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

function AlertBadge({ children, href }: { children: string; href: string }) {
  return (
    <Link
      href={href}
      className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-300"
    >
      {children}
    </Link>
  );
}

function assessmentFocusHref(siteId: string, elderId: string, focus: AssessmentFocus) {
  return buildAssessmentScalesHref(siteId, { elderId, focus, edit: true });
}

function tabForFocus(focus: AssessmentFocus | null): AssessmentTab {
  switch (focus) {
    case 'npiq':
      return 'npiq';
    case 'cdr':
    case 'site':
    case 'adl':
    case 'iadl':
    case 'levelAlert':
      return 'site';
    case 'certificate':
    case 'careVisit':
      return 'certificate';
    case 'satisfaction':
    case 'caregiverBurden':
      return 'feedback';
    default:
      return 'overview';
  }
}

function focusLabel(focus: AssessmentFocus) {
  switch (focus) {
    case 'npiq':
      return 'NPI';
    case 'cdr':
      return 'CDR';
    case 'site':
      return '據點評估';
    case 'adl':
      return 'ADL';
    case 'iadl':
      return 'IADL';
    case 'certificate':
      return '診斷書';
    case 'careVisit':
      return '關懷訪視';
    case 'satisfaction':
      return '滿意度調查';
    case 'caregiverBurden':
      return '照顧者負荷';
    case 'levelAlert':
      return '評估等級警示';
  }
}

function focusForAlert(alert: string): AssessmentFocus {
  if (alert.includes('NPIQ') || alert.includes('NPI')) return 'npiq';
  if (alert.includes('CDR')) return 'cdr';
  if (alert.includes('據點')) return 'site';
  if (alert.includes('診斷書')) return 'certificate';
  if (alert.includes('負荷')) return 'caregiverBurden';
  return 'levelAlert';
}

function buildFocusActions(elder: AssessmentCenterItem) {
  const alertActions = elder.assessmentAlerts.map((alert) => ({ label: alert, focus: focusForAlert(alert) }));
  if (alertActions.length > 0) return alertActions;
  return [
    { label: '補填 NPI', focus: 'npiq' as const },
    { label: '補填 CDR / 據點', focus: 'site' as const },
    { label: '補填診斷書', focus: 'certificate' as const },
  ];
}

function hasTrackingData(elder: AssessmentCenterItem) {
  return (
    elder.npiqHistory.length > 0 ||
    !!elder.legacyCdrLevel ||
    !!elder.legacySiteAssessment ||
    elder.adlHistory.length > 0 ||
    elder.iadlHistory.length > 0 ||
    elder.certificateHistory.length > 0 ||
    elder.satisfactionHistory.length > 0 ||
    elder.caregiverBurdenHistory.length > 0
  );
}

function needsCoreAssessment(elder: AssessmentCenterItem) {
  return elder.npiqHistory.length === 0 || !elder.legacyCdrLevel || !elder.legacySiteAssessment;
}

function needsCertificateAttention(elder: AssessmentCenterItem) {
  const latestCertificate = elder.certificateHistory[0];
  if (!latestCertificate) return true;

  const reminder = getCertificateReminder(latestCertificate.assessedAt);
  return reminder.isExpired || reminder.isDueSoon;
}

function isHighBurdenCase(elder: AssessmentCenterItem) {
  return (elder.caregiverBurdenHistory[0]?.score ?? 0) >= 41;
}

function hasFamilyFeedback(elder: AssessmentCenterItem) {
  return elder.satisfactionHistory.length > 0 || elder.caregiverBurdenHistory.length > 0;
}

function matchesQuickFilter(elder: AssessmentCenterItem, filter: AssessmentQuickFilter | null) {
  switch (filter) {
    case 'tracked':
      return hasTrackingData(elder);
    case 'missingCore':
      return needsCoreAssessment(elder);
    case 'certificateAttention':
      return needsCertificateAttention(elder);
    case 'highBurden':
      return isHighBurdenCase(elder);
    case 'feedback':
      return hasFamilyFeedback(elder);
    default:
      return true;
  }
}

type Tone = 'gray' | 'emerald' | 'red' | 'amber' | 'sky' | 'violet';

function panelToneClass(tone: Tone) {
  switch (tone) {
    case 'emerald':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'red':
      return 'border-red-200 bg-red-50 text-red-900';
    case 'amber':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'sky':
      return 'border-sky-200 bg-sky-50 text-sky-900';
    case 'violet':
      return 'border-violet-200 bg-violet-50 text-violet-900';
    default:
      return 'border-gray-200 bg-gray-50 text-gray-900';
  }
}

function activePanelToneClass(tone: Tone) {
  switch (tone) {
    case 'emerald':
      return 'border-emerald-400 bg-emerald-100 text-emerald-950 ring-emerald-300';
    case 'red':
      return 'border-red-400 bg-red-100 text-red-950 ring-red-300';
    case 'amber':
      return 'border-amber-400 bg-amber-100 text-amber-950 ring-amber-300';
    case 'sky':
      return 'border-sky-400 bg-sky-100 text-sky-950 ring-sky-300';
    case 'violet':
      return 'border-violet-400 bg-violet-100 text-violet-950 ring-violet-300';
    default:
      return 'border-gray-400 bg-gray-100 text-gray-950 ring-gray-300';
  }
}

function displaySiteAssessment(value: string | null | undefined) {
  if (!value) return '尚未填寫';
  if (value === 'A') return 'A（功能最佳）';
  if (value === 'B') return 'B（中等支持）';
  if (value === 'C') return 'C（需較多支持）';
  return value;
}

function siteAssessmentTone(value: string | null | undefined): Tone {
  if (value === 'A') return 'emerald';
  if (value === 'B') return 'amber';
  if (value === 'C') return 'red';
  return 'gray';
}
