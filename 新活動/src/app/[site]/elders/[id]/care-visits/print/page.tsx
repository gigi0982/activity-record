import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';
import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/PrintButton';
import { getSiteConfig } from '@/config/sites';
import { canAccessSite } from '@/lib/auth';
import { formatDateInput } from '@/lib/date-utils';
import { getCareVisitReminder, normalizeCareVisitRecords, type CareVisitRecord } from '@/lib/elder-care';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/session';

const MONTH_OPTIONS = [
  { value: '', label: '全年' },
  { value: '01', label: '1 月' },
  { value: '02', label: '2 月' },
  { value: '03', label: '3 月' },
  { value: '04', label: '4 月' },
  { value: '05', label: '5 月' },
  { value: '06', label: '6 月' },
  { value: '07', label: '7 月' },
  { value: '08', label: '8 月' },
  { value: '09', label: '9 月' },
  { value: '10', label: '10 月' },
  { value: '11', label: '11 月' },
  { value: '12', label: '12 月' },
];

function defaultRocYear() {
  return new Date().getFullYear() - 1911;
}

function parseRocYear(value: string | undefined) {
  if (!value) return defaultRocYear();
  const year = Number(value);
  if (!Number.isInteger(year) || year < 1 || year > 999) return defaultRocYear();
  return year;
}

function parseMonth(value: string | undefined) {
  return MONTH_OPTIONS.some((option) => option.value === value) ? value || '' : '';
}

function formatDisplayDate(date: Date | string | null | undefined) {
  const value = formatDateInput(date);
  return value || '—';
}

function toRocDate(date: Date | string | null | undefined) {
  const value = formatDateInput(date);
  if (!value) return '—';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return `民國 ${year - 1911} 年 ${month} 月 ${day} 日`;
}

function filterCareVisitRecords(records: CareVisitRecord[], rocYear: number, month: string) {
  const gregorianYear = rocYear + 1911;
  return records
    .filter((record) => {
      if (!record.visitedAt.startsWith(`${gregorianYear}-`)) return false;
      if (!month) return true;
      return record.visitedAt.startsWith(`${gregorianYear}-${month}`);
    })
    .sort((a, b) => a.visitedAt.localeCompare(b.visitedAt));
}

function getFilterLabel(rocYear: number, month: string) {
  if (!month) return `民國 ${rocYear} 年全年`;
  return `民國 ${rocYear} 年 ${Number(month)} 月`;
}

export default async function ElderCareVisitPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string; id: string }>;
  searchParams: Promise<{ year?: string; month?: string; includeDeleted?: string }>;
}) {
  const [{ site: siteId, id: elderId }, sp, currentUser] = await Promise.all([params, searchParams, requireUser()]);
  if (!canAccessSite(currentUser, siteId)) throw new Error('FORBIDDEN');

  const site = getSiteConfig(siteId);
  if (!site) notFound();

  const rocYear = parseRocYear(sp.year);
  const month = parseMonth(sp.month);
  const includeDeleted = currentUser.role === 'superAdmin' && sp.includeDeleted === '1';
  const filterLabel = getFilterLabel(rocYear, month);

  const elder = await prisma.elder.findFirst({
    where: { id: elderId, siteId },
    select: {
      id: true,
      name: true,
      caseNumber: true,
      intakeDate: true,
      createdAt: true,
      isLivingAlone: true,
      careVisitRecords: true,
    },
  });

  if (!elder) notFound();

  const careVisitRecords = normalizeCareVisitRecords(elder.careVisitRecords, { includeDeleted });
  const activeCareVisitRecords = normalizeCareVisitRecords(elder.careVisitRecords);
  const filteredRecords = filterCareVisitRecords(careVisitRecords, rocYear, month);
  const reminder = getCareVisitReminder({
    isLivingAlone: elder.isLivingAlone,
    intakeDate: elder.intakeDate,
    createdAt: elder.createdAt,
    careVisitRecords: activeCareVisitRecords,
  });

  return (
    <div className="safe-area-x mx-auto max-w-5xl py-4 sm:py-6 print:max-w-none print:bg-white print:p-0">
      <div className="print:hidden mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/${siteId}/elders/assessment-scales`}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <ArrowLeft className="h-4 w-4" />
          回據點評估
        </Link>
        <PrintButton
          label="列印 / 另存 PDF"
          audit={{
            siteId,
            targetType: 'elder-care-visits',
            targetId: elder.id,
            metadata: {
              elderName: elder.name,
              caseNumber: elder.caseNumber,
              filter: filterLabel,
              recordCount: filteredRecords.length,
              includeDeleted,
            },
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
        />
      </div>

      <section className="print:hidden mb-4 rounded-2xl border border-sky-100 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2 text-sky-900">
          <Printer className="h-5 w-5" />
          <div>
            <h1 className="text-xl font-bold">單一長者關懷訪視列印</h1>
            <p className="text-sm text-sky-700">
              可依評鑑年度或月份篩選後列印；預設不含已刪除紀錄，只有超級管理者可選擇包含。
            </p>
          </div>
        </div>
        <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
          <label className="block">
            <span className="text-sm font-medium text-gray-700">民國年度</span>
            <input
              name="year"
              type="number"
              min="1"
              max="999"
              defaultValue={rocYear}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base"
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">月份</span>
            <select name="month" defaultValue={month} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base">
              {MONTH_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {currentUser.role === 'superAdmin' ? (
            <label className="flex min-h-12 items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800 md:col-span-2">
              <input type="checkbox" name="includeDeleted" value="1" defaultChecked={includeDeleted} className="h-4 w-4" />
              包含已刪除紀錄（列印時會標示刪除原因）
            </label>
          ) : null}
          <button className="self-end rounded-xl bg-sky-600 px-5 py-3 text-base font-semibold text-white hover:bg-sky-700">
            套用篩選
          </button>
        </form>
      </section>

      <section className="rounded-2xl bg-white p-6 shadow-sm print:rounded-none print:p-0 print:shadow-none">
        <div className="border-b border-gray-200 pb-4 text-center print:pb-3">
          <p className="text-sm text-gray-500">{site.name}</p>
          <h2 className="mt-1 text-2xl font-bold text-gray-900 print:text-xl">單一長者關懷訪視紀錄</h2>
          <p className="mt-1 text-sm text-gray-600">{filterLabel}</p>
        </div>

        <div className="mt-5 grid gap-3 text-sm md:grid-cols-2 print:grid-cols-2 print:gap-2 print:text-xs">
          <InfoItem label="長者姓名" value={elder.name} />
          <InfoItem label="個案編號" value={elder.caseNumber || '—'} />
          <InfoItem label="收案日期" value={toRocDate(elder.intakeDate)} />
          <InfoItem label="是否獨居" value={elder.isLivingAlone ? '是' : '否'} />
          <InfoItem label="關懷訪視頻率提醒" value={`${reminder.intervalLabel}；下次到期：${formatDisplayDate(reminder.nextDueDate)}；${reminder.statusLabel}`} wide />
          <InfoItem
            label="列印範圍"
            value={`${filterLabel}，共 ${filteredRecords.length} 筆${includeDeleted ? '（含已刪除）' : ''}`}
            wide
          />
        </div>

        <div className="mt-6 overflow-x-auto print:mt-4 print:overflow-visible">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm print:min-w-full print:text-xs">
            <thead>
              <tr className="bg-gray-100 text-gray-700 print:bg-white">
                {['序', '訪視日期', '訪視內容', '狀態'].map((header) => (
                  <th key={header} className="border border-gray-300 px-3 py-2 font-semibold">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={4} className="border border-gray-300 px-3 py-6 text-center text-gray-500">
                    此範圍尚無關懷訪視紀錄。
                  </td>
                </tr>
              ) : (
                filteredRecords.map((record, index) => (
                  <tr key={record.id || `${record.visitedAt}-${index}`} className={`align-top ${record.deletedAt ? 'bg-red-50 print:bg-white' : ''}`}>
                    <td className="w-16 border border-gray-300 px-3 py-2 text-center">{index + 1}</td>
                    <td className="w-40 border border-gray-300 px-3 py-2 whitespace-nowrap">{toRocDate(record.visitedAt)}</td>
                    <td className="border border-gray-300 px-3 py-2 leading-6 whitespace-pre-wrap">{record.note}</td>
                    <td className="w-56 border border-gray-300 px-3 py-2 text-sm leading-6">
                      {record.deletedAt ? (
                        <div className="text-red-800">
                          <div className="font-semibold">已刪除</div>
                          <div>原因：{record.deleteReason || '未記錄'}</div>
                          <div>刪除者：{record.deletedByName || '—'}</div>
                        </div>
                      ) : (
                        '有效'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-6 grid gap-3 text-xs text-gray-500 md:grid-cols-2 print:mt-5 print:grid-cols-2">
          <p>列印時間：{new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}</p>
          <p className="md:text-right">本表供評鑑佐證使用；已刪除紀錄預設排除，僅超級管理者可於列印時納入。</p>
        </div>
      </section>
    </div>
  );
}

function InfoItem({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={`rounded-xl border border-gray-200 px-4 py-3 print:rounded-none print:px-2 print:py-1 ${wide ? 'md:col-span-2 print:col-span-2' : ''}`}>
      <dt className="text-xs font-medium text-gray-500">{label}</dt>
      <dd className="mt-1 font-semibold text-gray-900">{value}</dd>
    </div>
  );
}
