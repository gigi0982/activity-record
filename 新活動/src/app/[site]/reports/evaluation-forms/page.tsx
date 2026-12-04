import { FileSpreadsheet } from 'lucide-react';
import { ExcelDownloadButton, type ExcelSheet } from '@/components/ExcelDownloadButton';
import { BackLink } from '@/components/BackLink';
import { PrintButton } from '@/components/PrintButton';
import { getSiteConfig } from '@/config/sites';
import { prisma } from '@/lib/prisma';
import { normalizeCareVisitRecords } from '@/lib/elder-care';
import { namesMissingIntakeDate, rosterRowBetween, wasServedBetween } from '@/lib/elder-closure';
import { requirePageUser } from '@/lib/session';
import { todayTW } from '@/lib/utils';

type FormType =
  | 'intake'
  | 'interests'
  | 'source-analysis'
  | 'source-roster'
  | 'care-visits'
  | 'monthly-government';
type CaseStatusFilter = 'active' | 'closed' | 'all';

function defaultRocYear() {
  return Number(todayTW().slice(0, 4)) - 1911;
}

function defaultMonth() {
  return todayTW().slice(0, 7);
}

function rocYearRange(year: number) {
  const gregorian = year + 1911;
  return {
    start: new Date(Date.UTC(gregorian, 0, 1)),
    end: new Date(Date.UTC(gregorian + 1, 0, 1)),
  };
}

function formatDate(date: Date | null) {
  return date ? date.toISOString().split('T')[0] : '—';
}

function ageText(birthDate: Date | null, rocYear: number) {
  if (!birthDate) return '—';
  const year = rocYear + 1911;
  return String(year - birthDate.getFullYear());
}

function compactNotes(notes: string | null) {
  if (!notes) return '—';
  const matched = notes
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('個案特性：'));
  return (matched || notes).replace(/^個案特性：/, '').slice(0, 80) || '—';
}

type EvaluationElder = {
  id: string;
  caseNumber: string | null;
  intakeDate: Date | null;
  closureDate: Date | null;
  closureReason: string | null;
  closureNotes: string | null;
  name: string;
  gender: string | null;
  isActive: boolean;
  birthDate: Date | null;
  cmsLevel: string | null;
  cdrLevel: string | null;
  caseSource: string | null;
  followUpHospital: string | null;
  dynamicInterests: string[];
  staticInterests: string[];
  notes: string | null;
  isLivingAlone: boolean;
  careVisitRecords: unknown;
  createdAt: Date;
};

type CareVisitExportRow = {
  elderId: string;
  elderName: string;
  caseNumber: string | null;
  isLivingAlone: boolean;
  visitedAt: string;
  note: string;
};

type MonthlyGovernmentReport = {
  month: string;
  siteName: string;
  maleCount: number;
  femaleCount: number;
  unknownGenderCount: number;
  unknownGenderNames: string[];
  missingIntakeNames: string[];
  staffingText: string;
  formUrl: string;
};

function matchesSourceFilter(elder: { caseSource: string | null; followUpHospital: string | null }, filter: string) {
  if (filter === 'all') return true;
  if (filter === 'unknown') return !elder.caseSource?.trim() && !elder.followUpHospital?.trim();
  const text = `${elder.caseSource || ''} ${elder.followUpHospital || ''}`;
  const keywords: Record<string, string[]> = {
    boai: ['博愛'],
    st_mary: ['聖母'],
    health_center: ['衛生所'],
    site: ['據點'],
  };
  return (keywords[filter] || [filter]).some((keyword) => text.includes(keyword));
}

function normalizeSourceOption(value: string | null) {
  const text = value?.trim();
  return text || '未填';
}

function buildDistribution(elders: EvaluationElder[], key: 'caseSource' | 'followUpHospital') {
  const counts = new Map<string, number>();
  elders.forEach((elder) => {
    const label = normalizeSourceOption(elder[key]);
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-Hant'));
}

function buildPieGradient(rows: Array<{ label: string; count: number }>) {
  const colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (!total) return { gradient: '#f3f4f6', colors };
  let cursor = 0;
  const stops = rows.map((row, index) => {
    const start = cursor;
    cursor += (row.count / total) * 100;
    return `${colors[index % colors.length]} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
  });
  return { gradient: `conic-gradient(${stops.join(', ')})`, colors };
}

function parseCaseStatusFilter(value: string | undefined): CaseStatusFilter {
  return value === 'closed' || value === 'all' ? value : 'active';
}

function caseStatusLabel(status: CaseStatusFilter) {
  return {
    active: '目前服務中',
    closed: '結案',
    all: '全部個案',
  }[status];
}

function elderStatusText(elder: Pick<EvaluationElder, 'isActive' | 'closureDate'>) {
  return elder.closureDate ? '結案' : elder.isActive ? '服務中' : '已停用';
}

export default async function EvaluationFormsPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ year?: string; month?: string; form?: string; source?: string; status?: string; staffing?: string }>;
}) {
  await requirePageUser();
  const { site: siteId } = await params;
  const sp = await searchParams;
  const rocYear = Number(sp.year || defaultRocYear());
  const month = /^\d{4}-\d{2}$/.test(String(sp.month || '')) ? String(sp.month) : defaultMonth();
  const form = (
    sp.form === 'interests' ||
    sp.form === 'source-analysis' ||
    sp.form === 'source-roster' ||
    sp.form === 'care-visits' ||
    sp.form === 'monthly-government' ||
    sp.form === 'boai'
      ? sp.form === 'boai'
        ? 'source-roster'
        : sp.form
      : 'intake'
  ) as FormType;
  const source = form === 'monthly-government' ? 'all' : sp.source || 'all';
  const status = form === 'monthly-government' ? 'active' : parseCaseStatusFilter(sp.status);
  const staffingText = String(sp.staffing || '').trim();
  const { start, end } = rocYearRange(rocYear);
  const siteConfig = getSiteConfig(siteId);
  const byYear = !(form === 'interests' || form === 'care-visits' || form === 'monthly-government');
  // 結案與全部個案的年度清冊要含返案前的期間，查回來再依期間篩選。
  const withHistory = byYear && status !== 'active';

  const records = await prisma.elder.findMany({
    where: {
      siteId,
      // 月報的當期名單在下面依收結案日期篩選，這裡要連結案者一起撈。
      ...(status === 'active' && form !== 'monthly-government'
        ? { isActive: true }
        : status === 'closed' && !withHistory
          ? { isActive: false, closureDate: { not: null } }
          : { OR: [{ isActive: true }, { closureDate: { not: null } }] }),
      ...(byYear && status === 'active' ? { intakeDate: { gte: start, lt: end } } : {}),
    },
    select: {
      id: true,
      caseNumber: true,
      intakeDate: true,
      closureDate: true,
      closureReason: true,
      closureNotes: true,
      serviceHistory: true,
      gender: true,
      name: true,
      isActive: true,
      birthDate: true,
      cmsLevel: true,
      cdrLevel: true,
      caseSource: true,
      followUpHospital: true,
        dynamicInterests: true,
        staticInterests: true,
        notes: true,
        isLivingAlone: true,
        careVisitRecords: true,
        createdAt: true,
    },
    orderBy: form === 'interests' || form === 'monthly-government' ? [{ name: 'asc' }] : [{ intakeDate: 'asc' }, { name: 'asc' }],
  });

  const yearStart = formatDate(start);
  const yearEnd = formatDate(new Date(end.getTime() - 1));
  const elders =
    byYear && status !== 'active'
      ? records
          .flatMap((elder) => rosterRowBetween(elder, status, yearStart, yearEnd) ?? [])
          .sort(
            (a, b) =>
              (a.intakeDate?.getTime() ?? Infinity) - (b.intakeDate?.getTime() ?? Infinity) ||
              a.name.localeCompare(b.name, 'zh-Hant')
          )
      : records;

  // 月份最後一天一律用 31：只做 YYYY-MM-DD 字串比較。
  const monthStart = `${month}-01`;
  const periodElders =
    form === 'monthly-government' ? elders.filter((elder) => wasServedBetween(elder, monthStart, `${month}-31`)) : elders;
  const filteredElders = periodElders.filter((elder) => matchesSourceFilter(elder, source));
  const careVisitRows = buildCareVisitRows(filteredElders, start, end);
  const monthlyGovernmentReport = buildMonthlyGovernmentReport({
    elders: periodElders,
    missingIntakeNames: namesMissingIntakeDate(elders, monthStart),
    month,
    siteName: siteConfig?.name || siteId,
    staffingText,
  });
  const title = {
    intake: `${rocYear}年收案清冊`,
    interests: '長者興趣分類表',
    'source-analysis': `${rocYear}年個案來源分析`,
    'source-roster': `${rocYear}年來源/醫院篩選清冊`,
    'care-visits': `${rocYear}年關懷訪視紀錄`,
    'monthly-government': `${month} 主管機關月報填寫摘要`,
  }[form];
  const excelSheets =
    form === 'interests'
      ? buildInterestSheets(filteredElders)
      : form === 'monthly-government'
        ? [buildMonthlyGovernmentSheet(title, monthlyGovernmentReport)]
      : form === 'care-visits'
        ? [buildCareVisitSheet(title, careVisitRows)]
      : form === 'source-analysis'
        ? buildSourceAnalysisSheets(filteredElders, rocYear)
        : [buildRosterSheet(title, filteredElders, rocYear)];
  const statusLabel = form === 'monthly-government' ? '當月在案' : caseStatusLabel(status);
  const excelFilename = `${title}-${statusLabel}-${todayTW()}.xls`;

  return (
    <div className="safe-area-x mx-auto max-w-6xl py-4 sm:py-5 print:max-w-none print:bg-white print:p-0">
      <div className="print:hidden">
        <BackLink href={`/${siteId}`} className="mb-4">返回首頁</BackLink>
        <div className="mb-4 rounded-xl bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-start gap-3">
            <div className="rounded-xl bg-red-50 p-3 text-red-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-800">評鑑表單</h1>
              <p className="mt-1 text-sm text-gray-500">下拉選擇委員需要看的清冊或圖表，系統會自動整理成列印友善表格。</p>
            </div>
          </div>
          <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_1.4fr_auto]">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">年度（民國）</span>
              <input
                type="number"
                name="year"
                defaultValue={rocYear}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">月份（月報用）</span>
              <input
                type="month"
                name="month"
                defaultValue={month}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">個案狀態</span>
              <select
                name="status"
                defaultValue={status}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                <option value="active">目前服務中</option>
                <option value="closed">結案</option>
                <option value="all">全部個案</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">表單類型</span>
              <select
                name="form"
                defaultValue={form}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                <option value="intake">{rocYear}年收案清冊</option>
                <option value="interests">長者興趣分類表</option>
                <option value="source-analysis">個案來源分析圖表</option>
                <option value="source-roster">來源 / 醫院篩選清冊</option>
                <option value="care-visits">關懷訪視紀錄</option>
                <option value="monthly-government">主管機關每月填報摘要</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">來源 / 醫院</span>
              <select
                name="source"
                defaultValue={source}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
              >
                <option value="all">全部</option>
                <option value="boai">博愛</option>
                <option value="st_mary">聖母</option>
                <option value="health_center">衛生所</option>
                <option value="site">據點開發</option>
                <option value="unknown">未填</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">現場工作人員任職人數（月報用）</span>
              <input
                name="staffing"
                defaultValue={staffingText}
                placeholder="例如 A1女,B2女,C1男"
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              />
            </label>
            <button className="mt-5 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 md:col-span-2 xl:col-span-1">
              產出表單
            </button>
          </form>
        </div>
      </div>

      <section className="rounded-xl bg-white p-5 shadow-sm print:rounded-none print:p-0 print:shadow-none">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-4">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
            <p className="mt-1 text-sm text-gray-500">
              {statusLabel}・共 {filteredElders.length} 位長者
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ExcelDownloadButton
              filename={excelFilename}
              sheets={excelSheets}
              audit={{
                siteId,
                targetType: 'report.evaluation_forms_excel',
                targetId: form,
                metadata: { form, rocYear, month, status, rowCount: filteredElders.length },
              }}
            />
            <PrintButton
              audit={{
                siteId,
                filename: `${title}.pdf`,
                targetType: 'report.evaluation_forms_print',
                targetId: form,
                metadata: { form, rocYear, month, status, rowCount: filteredElders.length },
              }}
            />
          </div>
        </div>

        {form === 'monthly-government' ? (
          <MonthlyGovernmentFormReport report={monthlyGovernmentReport} />
        ) : form === 'interests' ? (
          <InterestReport elders={filteredElders} />
        ) : (
          form === 'source-analysis' ? (
            <SourceAnalysis elders={filteredElders} rocYear={rocYear} status={status} />
          ) : form === 'care-visits' ? (
            <CareVisitReport rows={careVisitRows} rocYear={rocYear} />
          ) : (
            <RosterTable elders={filteredElders} rocYear={rocYear} />
          )
        )}
      </section>
    </div>
  );
}

function RosterTable({
  elders,
  rocYear,
}: {
  elders: EvaluationElder[];
  rocYear: number;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-[1400px] w-full border-collapse text-left text-sm print:min-w-full print:text-xs">
        <thead>
          <tr className="bg-gray-100 text-gray-600">
            {[
              '序',
              '狀態',
               '個案編號',
               '姓名',
               '收案日期',
               '結案日期',
               '結案原因',
               '結案備註',
               '年齡',
               '來源',
              '確診醫院',
              'CMS',
              'CDR',
              '興趣摘要',
              '個案特性摘要',
            ].map(
              (header) => (
                <th key={header} className="border border-gray-300 px-2 py-2">
                  {header}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody>
          {elders.map((elder, index) => (
            <tr key={`${elder.caseNumber || elder.name}-${index}`} className="align-top">
              <td className="border border-gray-300 px-2 py-2">{index + 1}</td>
              <td className="border border-gray-300 px-2 py-2">{elderStatusText(elder)}</td>
              <td className="border border-gray-300 px-2 py-2">{elder.caseNumber || '—'}</td>
              <td className="border border-gray-300 px-2 py-2 font-medium">{elder.name}</td>
              <td className="border border-gray-300 px-2 py-2">{formatDate(elder.intakeDate)}</td>
              <td className="border border-gray-300 px-2 py-2">{formatDate(elder.closureDate)}</td>
              <td className="border border-gray-300 px-2 py-2">{elder.closureReason || '—'}</td>
              <td className="border border-gray-300 px-2 py-2">{elder.closureNotes || '—'}</td>
              <td className="border border-gray-300 px-2 py-2">{ageText(elder.birthDate, rocYear)}</td>
              <td className="border border-gray-300 px-2 py-2">{elder.caseSource || '—'}</td>
              <td className="border border-gray-300 px-2 py-2">{elder.followUpHospital || '—'}</td>
              <td className="border border-gray-300 px-2 py-2">{elder.cmsLevel || '—'}</td>
              <td className="border border-gray-300 px-2 py-2">{elder.cdrLevel || '—'}</td>
              <td className="border border-gray-300 px-2 py-2">
                {[...elder.dynamicInterests, ...elder.staticInterests].join('、') || '—'}
              </td>
              <td className="border border-gray-300 px-2 py-2">{compactNotes(elder.notes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InterestReport({
  elders,
}: {
  elders: Array<Pick<EvaluationElder, 'name' | 'dynamicInterests' | 'staticInterests'>>;
}) {
  const dynamicGroups = groupByInterest(elders, 'dynamicInterests');
  const staticGroups = groupByInterest(elders, 'staticInterests');
  return (
    <div className="grid gap-5 md:grid-cols-2 print:grid-cols-2">
      <InterestTable title="動態興趣分類" groups={dynamicGroups} />
      <InterestTable title="靜態興趣分類" groups={staticGroups} />
    </div>
  );
}

function SourceAnalysis({
  elders,
  rocYear,
  status,
}: {
  elders: EvaluationElder[];
  rocYear: number;
  status: CaseStatusFilter;
}) {
  const sourceRows = buildDistribution(elders, 'caseSource');
  const hospitalRows = buildDistribution(elders, 'followUpHospital');
  const activeCount = elders.filter((elder) => elder.isActive && !elder.closureDate).length;
  const closedCount = elders.filter((elder) => elder.closureDate).length;
  const statusCards =
    status === 'all'
      ? [
          { label: '服務中', value: `${activeCount} 位` },
          { label: '結案', value: `${closedCount} 位` },
        ]
      : [{ label: '個案狀態', value: caseStatusLabel(status) }];
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-4 print:grid-cols-4">
        <SummaryCard label="分析個案數" value={`${elders.length} 位`} />
        {statusCards.map((card) => (
          <SummaryCard key={card.label} label={card.label} value={card.value} />
        ))}
        <SummaryCard label="個案來源類別" value={`${sourceRows.length} 類`} />
        <SummaryCard label="確診/轉介醫院" value={`${hospitalRows.length} 類`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2 print:grid-cols-2">
        <PieChart title="個案來源分布" rows={sourceRows} />
        <PieChart title="醫院 / 轉介單位分布" rows={hospitalRows} />
      </div>
      <RosterTable elders={elders} rocYear={rocYear} />
    </div>
  );
}

function CareVisitReport({ rows, rocYear }: { rows: CareVisitExportRow[]; rocYear: number }) {
  const elderCount = new Set(rows.map((row) => row.elderId)).size;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3 print:grid-cols-3">
        <SummaryCard label="年度" value={`民國 ${rocYear} 年`} />
        <SummaryCard label="長者數" value={`${elderCount} 位`} />
        <SummaryCard label="訪視紀錄數" value={`${rows.length} 筆`} />
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-[1000px] w-full border-collapse text-left text-sm print:min-w-full print:text-xs">
          <thead>
            <tr className="bg-gray-100 text-gray-600">
              {['序', '個案編號', '姓名', '提醒頻率', '訪視日期', '訪視內容'].map((header) => (
                <th key={header} className="border border-gray-300 px-2 py-2">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="border border-gray-300 px-2 py-8 text-center text-gray-500">
                  此年度尚無關懷訪視紀錄
                </td>
              </tr>
            ) : (
              rows.map((row, index) => (
                <tr key={`${row.elderId}-${row.visitedAt}-${index}`} className="align-top">
                  <td className="border border-gray-300 px-2 py-2">{index + 1}</td>
                  <td className="border border-gray-300 px-2 py-2">{row.caseNumber || '—'}</td>
                  <td className="border border-gray-300 px-2 py-2 font-medium">{row.elderName}</td>
                  <td className="border border-gray-300 px-2 py-2">
                    {row.isLivingAlone ? '獨居／每月' : '一般／每三個月'}
                  </td>
                  <td className="border border-gray-300 px-2 py-2">{row.visitedAt}</td>
                  <td className="border border-gray-300 px-2 py-2 whitespace-pre-wrap">{row.note}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MonthlyGovernmentFormReport({ report }: { report: MonthlyGovernmentReport }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
        <div className="font-semibold">主管機關 Google 表單填寫資訊</div>
        <p className="mt-1 text-emerald-800">
          月報欄位共有 4 項：據點名稱、男服務人數、女服務人數、現場工作人員任職人數。前 3 項由系統自動整理，最後 1 項可在上方輸入後一起列印 / 匯出。
        </p>
        <a
          href={report.formUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
        >
          打開主管機關 Google 表單
        </a>
      </div>

      <div className="grid gap-4 md:grid-cols-4 print:grid-cols-4">
        <SummaryCard label="填報月份" value={report.month} />
        <SummaryCard label="男服務人數" value={`${report.maleCount} 人`} />
        <SummaryCard label="女服務人數" value={`${report.femaleCount} 人`} />
        <SummaryCard label="未填性別" value={`${report.unknownGenderCount} 人`} />
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-[720px] w-full border-collapse text-left text-sm print:min-w-full print:text-xs">
          <thead>
            <tr className="bg-gray-100 text-gray-600">
              {['Google 表單欄位', '建議填寫值', '說明'].map((header) => (
                <th key={header} className="border border-gray-300 px-3 py-2">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-gray-300 px-3 py-2 font-medium">據點名稱</td>
              <td className="border border-gray-300 px-3 py-2">{report.siteName}</td>
              <td className="border border-gray-300 px-3 py-2">依目前登入據點自動帶出</td>
            </tr>
            <tr>
              <td className="border border-gray-300 px-3 py-2 font-medium">本月服務人數：男(人)</td>
              <td className="border border-gray-300 px-3 py-2">{report.maleCount}</td>
              <td className="border border-gray-300 px-3 py-2">以該月在案（依收案／結案日期）且性別為「男」的長者計算</td>
            </tr>
            <tr>
              <td className="border border-gray-300 px-3 py-2 font-medium">本月服務人數：女(人)</td>
              <td className="border border-gray-300 px-3 py-2">{report.femaleCount}</td>
              <td className="border border-gray-300 px-3 py-2">以該月在案（依收案／結案日期）且性別為「女」的長者計算</td>
            </tr>
            <tr>
              <td className="border border-gray-300 px-3 py-2 font-medium">據點現場工作人員任職人數</td>
              <td className="border border-gray-300 px-3 py-2 whitespace-pre-wrap">{report.staffingText || '請在上方欄位輸入，例如 A1女,B2女,C1男'}</td>
              <td className="border border-gray-300 px-3 py-2">系統目前未保存員工職類 / 性別，因此此欄保留手動輸入</td>
            </tr>
          </tbody>
        </table>
      </div>

      {report.unknownGenderCount > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="font-semibold">提醒：有長者尚未填寫性別</div>
          <p className="mt-1 text-amber-800">
            共 {report.unknownGenderCount} 位：{report.unknownGenderNames.join('、')}
          </p>
        </div>
      ) : null}

      {report.missingIntakeNames.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="font-semibold">提醒：有長者尚未填寫收案日期</div>
          <p className="mt-1 text-amber-800">
            暫以建檔日期判斷是否列入該月，共 {report.missingIntakeNames.length} 位：{report.missingIntakeNames.join('、')}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
      <div className="text-sm text-gray-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-gray-900">{value}</div>
    </div>
  );
}

function PieChart({ title, rows }: { title: string; rows: Array<{ label: string; count: number }> }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const { gradient, colors } = buildPieGradient(rows);
  return (
    <section className="rounded-xl border border-gray-200 p-4">
      <h3 className="mb-3 text-lg font-bold text-gray-800">{title}</h3>
      {total === 0 ? (
        <div className="rounded-lg bg-gray-50 p-8 text-center text-sm text-gray-500">尚無資料</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <div
            aria-hidden="true"
            className="mx-auto h-40 w-40 rounded-full shadow-inner"
            style={{ background: gradient }}
          />
          <div className="space-y-2">
            {rows.map((row, index) => {
              const rate = total ? (row.count / total) * 100 : 0;
              return (
                <div key={row.label} className="flex items-center justify-between gap-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: colors[index % colors.length] }}
                    />
                    <span className="truncate text-gray-700">{row.label}</span>
                  </div>
                  <span className="shrink-0 font-medium text-gray-900">
                    {row.count} 位 / {rate.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function groupByInterest(
  elders: Array<{ name: string; dynamicInterests: string[]; staticInterests: string[] }>,
  key: 'dynamicInterests' | 'staticInterests'
) {
  const groups = new Map<string, string[]>();
  elders.forEach((elder) => {
    elder[key].forEach((interest) => {
      groups.set(interest, [...(groups.get(interest) || []), elder.name]);
    });
  });
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh-Hant'));
}

function buildRosterSheet(title: string, elders: EvaluationElder[], rocYear: number): ExcelSheet {
  const headers = [
    '序',
    '狀態',
    '個案編號',
    '姓名',
    '收案日期',
    '結案日期',
    '結案原因',
    '結案備註',
    '年齡',
    '來源',
    '確診醫院',
    'CMS',
    'CDR',
    '興趣摘要',
    '個案特性摘要',
  ];
  return {
    name: title,
    headers,
    rows: elders.map((elder, index) => [
      String(index + 1),
      elderStatusText(elder),
      elder.caseNumber || '',
      elder.name,
      formatDate(elder.intakeDate),
      formatDate(elder.closureDate),
      elder.closureReason || '',
      elder.closureNotes || '',
      ageText(elder.birthDate, rocYear),
      elder.caseSource || '',
      elder.followUpHospital || '',
      elder.cmsLevel || '',
      elder.cdrLevel || '',
      [...elder.dynamicInterests, ...elder.staticInterests].join('、'),
      compactNotes(elder.notes),
    ]),
  };
}

function buildInterestSheets(
  elders: Array<Pick<EvaluationElder, 'name' | 'dynamicInterests' | 'staticInterests'>>
): ExcelSheet[] {
  const headers = ['興趣', '人數', '長者'];
  return [
    {
      name: '動態興趣分類',
      headers,
      rows: groupByInterest(elders, 'dynamicInterests').map(([interest, names]) => [
        interest,
        String(names.length),
        names.join('、'),
      ]),
    },
    {
      name: '靜態興趣分類',
      headers,
      rows: groupByInterest(elders, 'staticInterests').map(([interest, names]) => [
        interest,
        String(names.length),
        names.join('、'),
      ]),
    },
  ];
}

function buildSourceAnalysisSheets(elders: EvaluationElder[], rocYear: number): ExcelSheet[] {
  return [
    {
      name: '個案來源分布',
      headers: ['來源', '人數', '比例'],
      rows: distributionRowsForExcel(buildDistribution(elders, 'caseSource'), elders.length),
    },
    {
      name: '醫院轉介分布',
      headers: ['醫院/單位', '人數', '比例'],
      rows: distributionRowsForExcel(buildDistribution(elders, 'followUpHospital'), elders.length),
    },
    buildRosterSheet('明細清冊', elders, rocYear),
  ];
}

function buildCareVisitRows(
  elders: EvaluationElder[],
  start: Date,
  end: Date
): CareVisitExportRow[] {
  return elders
    .flatMap((elder) =>
      normalizeCareVisitRecords(elder.careVisitRecords)
        .filter((record) => {
          const date = new Date(`${record.visitedAt}T00:00:00.000Z`);
          return date >= start && date < end;
        })
        .map((record) => ({
          elderId: elder.id,
          elderName: elder.name,
          caseNumber: elder.caseNumber,
          isLivingAlone: elder.isLivingAlone,
          visitedAt: record.visitedAt,
          note: record.note,
        }))
    )
    .sort((a, b) => a.visitedAt.localeCompare(b.visitedAt) || a.elderName.localeCompare(b.elderName, 'zh-Hant'));
}

function buildCareVisitSheet(title: string, rows: CareVisitExportRow[]): ExcelSheet {
  return {
    name: title,
    headers: ['序', '個案編號', '姓名', '提醒頻率', '訪視日期', '訪視內容'],
    rows: rows.map((row, index) => [
      String(index + 1),
      row.caseNumber || '',
      row.elderName,
      row.isLivingAlone ? '獨居／每月' : '一般／每三個月',
      row.visitedAt,
      row.note,
    ]),
  };
}

function buildMonthlyGovernmentReport({
  elders,
  missingIntakeNames,
  month,
  siteName,
  staffingText,
}: {
  elders: EvaluationElder[];
  missingIntakeNames: string[];
  month: string;
  siteName: string;
  staffingText: string;
}): MonthlyGovernmentReport {
  const maleCount = elders.filter((elder) => elder.gender === '男').length;
  const femaleCount = elders.filter((elder) => elder.gender === '女').length;
  const unknownGenderNames = elders
    .filter((elder) => elder.gender !== '男' && elder.gender !== '女')
    .map((elder) => elder.name);

  return {
    month,
    siteName,
    maleCount,
    femaleCount,
    unknownGenderCount: unknownGenderNames.length,
    unknownGenderNames,
    missingIntakeNames,
    staffingText,
    formUrl: 'https://forms.gle/7WSc8rMBLW5N9wRF6',
  };
}

function buildMonthlyGovernmentSheet(title: string, report: MonthlyGovernmentReport): ExcelSheet {
  return {
    name: title,
    headers: ['Google 表單欄位', '建議填寫值', '說明'],
    rows: [
      ['據點名稱', report.siteName, '依目前登入據點自動帶出'],
      ['本月服務人數：男(人)', String(report.maleCount), '以該月在案（依收案／結案日期）且性別為男的長者計算'],
      ['本月服務人數：女(人)', String(report.femaleCount), '以該月在案（依收案／結案日期）且性別為女的長者計算'],
      [
        '據點現場工作人員任職人數',
        report.staffingText,
        '系統目前未保存員工職類 / 性別，請手動輸入，例如 A1女,B2女,C1男',
      ],
      ['未填性別長者數', String(report.unknownGenderCount), report.unknownGenderNames.join('、')],
      ['未填收案日期長者數（以建檔日期判斷）', String(report.missingIntakeNames.length), report.missingIntakeNames.join('、')],
      ['Google 表單網址', report.formUrl, ''],
    ],
  };
}

function distributionRowsForExcel(rows: Array<{ label: string; count: number }>, total: number) {
  return rows.map((row) => [
    row.label,
    String(row.count),
    total ? `${((row.count / total) * 100).toFixed(1)}%` : '0%',
  ]);
}

function InterestTable({ title, groups }: { title: string; groups: Array<[string, string[]]> }) {
  return (
    <div>
      <h3 className="mb-2 text-lg font-bold text-gray-800">{title}</h3>
      <table className="w-full border-collapse text-sm print:text-xs">
        <thead>
          <tr className="bg-gray-100 text-gray-600">
            <th className="border border-gray-300 px-2 py-2 text-left">興趣</th>
            <th className="border border-gray-300 px-2 py-2 text-left">人數</th>
            <th className="border border-gray-300 px-2 py-2 text-left">長者</th>
          </tr>
        </thead>
        <tbody>
          {groups.length === 0 ? (
            <tr>
              <td colSpan={3} className="border border-gray-300 px-2 py-6 text-center text-gray-500">
                尚無資料
              </td>
            </tr>
          ) : (
            groups.map(([interest, names]) => (
              <tr key={interest} className="align-top">
                <td className="border border-gray-300 px-2 py-2 font-medium">{interest}</td>
                <td className="border border-gray-300 px-2 py-2">{names.length}</td>
                <td className="border border-gray-300 px-2 py-2">{names.join('、')}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
