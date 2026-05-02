import Link from 'next/link';
import { ArrowLeft, FileBarChart } from 'lucide-react';
import { ExcelDownloadButton, type ExcelSheet } from '@/components/ExcelDownloadButton';
import { prisma } from '@/lib/prisma';
import { QUICK_AUTO_DRIVER_NOTE, isQuickElderTransportTrip } from '@/lib/quick-registration';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03Usage,
  calculateTransportCopay,
  formatCurrency,
  getWelfareStatusLabel,
} from '@/lib/transport-billing';
import { getMonthRange } from '@/lib/utils';
import { createFinance } from '../expense/actions';

const INCOME_CATEGORIES = ['長照補助', '社會局', '自籌款', '家屬繳費', '其他收入'];
const YUANTA_COMPANY = {
  name: '社團法人宜蘭縣長期照護及社會福祉推廣協會',
  address: '宜蘭縣三星鄉大隱村三星路一段548號',
  phone: '03-9553227',
  companyCode: '38200',
};
const YUANTA_DEFAULT_MESSAGE = '三星樂智據點祝您佳節愉快(ﾉ>ω<)ﾉ';
const YUANTA_DEFAULT_NOTE = '請勿逾期繳費。便利商店繳費另需支付15元手續費。';
const YUANTA_HEADERS = [
  '繳款人識別碼\n(限20位英數字)',
  '繳款人姓名\n(限20位英數字)',
  '地址\n(限150位中文字)',
  '繳款總金額',
  '超商繳款期限\n(yyyymmdd)',
  '超商寬限期限\n(yyyymmdd)',
  '繳費年月\n(限20位英數字)',
  '通訊欄\n(限190位中文字)',
  '備註\n(限80位中文字)',
  '交通費',
  '餐費',
  '項目3',
  '項目4',
  '項目5',
  '項目6',
  '項目7',
  '項目8',
  '項目9',
  '項目10',
  '虛擬帳號銷帳碼',
  '條碼銷帳碼',
];

type YuantaChargeRow = {
  elderId: string;
  code: string;
  name: string;
  address: string;
  transportFee: number;
  mealFee: number;
  selfFundedFee: number;
  total: number;
  errors: string[];
};

function lastDayOfMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(year, monthNumber, 0).getDate();
}

function defaultMonthDate(month: string, day: number) {
  const safeDay = Math.min(day, lastDayOfMonth(month));
  return `${month}-${String(safeDay).padStart(2, '0')}`;
}

function periodFromMonth(month: string) {
  return month.replace('-', '');
}

function dateToBankText(date: string) {
  return date.replaceAll('-', '');
}

function countText(value: string) {
  return [...value].length;
}

function extractQuickElderId(description: string | null) {
  return description?.match(/\[quick:([^:\]]+):[^\]]+\]/)?.[1] ?? null;
}

function money(value: unknown) {
  return Math.round(Number(value || 0));
}

function padYuantaRow(row: string[]) {
  return [...row, ...Array(Math.max(0, YUANTA_HEADERS.length - row.length)).fill('')].slice(0, YUANTA_HEADERS.length);
}

function validateYuantaRow(row: Omit<YuantaChargeRow, 'errors'>, message: string, note: string) {
  const errors: string[] = [];
  if (!row.code) errors.push('缺繳款人識別碼');
  if (row.code && !/^[A-Za-z0-9]{1,20}$/.test(row.code)) errors.push('識別碼限 20 位英數字');
  if (!row.name) errors.push('缺姓名');
  if (countText(row.name) > 20) errors.push('姓名超過 20 字');
  if (!row.address) errors.push('缺繳費地址');
  if (countText(row.address) > 150) errors.push('地址超過 150 字');
  if (row.total <= 0) errors.push('總金額需大於 0');
  if (countText(message) > 190) errors.push('通訊欄超過 190 字');
  if (countText(note) > 80) errors.push('備註超過 80 字');
  return errors;
}

function buildYuantaChargeRows({
  records,
  elders,
  message,
  note,
}: {
  records: Array<{ category: string; amount: unknown; description: string | null }>;
  elders: Array<{
    id: string;
    name: string;
    caseNumber: string | null;
    bankPaymentCode: string | null;
    paymentAddress: string | null;
  }>;
  message: string;
  note: string;
}) {
  const elderMap = new Map(elders.map((elder) => [elder.id, elder]));
  const chargeMap = new Map<string, { transportFee: number; mealFee: number; selfFundedFee: number }>();
  const unassignedRecords: string[] = [];

  for (const record of records) {
    if (!['餐費收入', '交通自付額', '自費活動費'].includes(record.category)) continue;
    const elderId = extractQuickElderId(record.description);
    if (!elderId || !elderMap.has(elderId)) {
      unassignedRecords.push(`${record.category} ${money(record.amount)}`);
      continue;
    }
    const charge = chargeMap.get(elderId) ?? { transportFee: 0, mealFee: 0, selfFundedFee: 0 };
    if (record.category === '餐費收入') charge.mealFee += money(record.amount);
    if (record.category === '交通自付額') charge.transportFee += money(record.amount);
    if (record.category === '自費活動費') charge.selfFundedFee += money(record.amount);
    chargeMap.set(elderId, charge);
  }

  const rows = [...chargeMap.entries()]
    .map(([elderId, charge]) => {
      const elder = elderMap.get(elderId);
      if (!elder) return null;
      const row = {
        elderId,
        code: (elder.bankPaymentCode || elder.caseNumber || '').trim(),
        name: elder.name.trim(),
        address: (elder.paymentAddress || '').trim(),
        ...charge,
        total: charge.transportFee + charge.mealFee + charge.selfFundedFee,
      };
      return { ...row, errors: validateYuantaRow(row, message, note) };
    })
    .filter((row): row is YuantaChargeRow => !!row && row.total > 0)
    .sort((a, b) => a.code.localeCompare(b.code, 'en') || a.name.localeCompare(b.name, 'zh-Hant'));

  return { rows, unassignedRecords };
}

function buildYuantaSheet({
  feeName,
  period,
  dueDate,
  graceDate,
  message,
  note,
  rows,
}: {
  feeName: string;
  period: string;
  dueDate: string;
  graceDate: string;
  message: string;
  note: string;
  rows: YuantaChargeRow[];
}): ExcelSheet {
  const rawRows = [
    padYuantaRow(['收款企業名稱', YUANTA_COMPANY.name, '長度限100位中文字(必填)']),
    padYuantaRow(['收款企業地址', YUANTA_COMPANY.address, '長度限150位中文字(必填)']),
    padYuantaRow(['收款企業電話', YUANTA_COMPANY.phone, '長度限50位中文字(必填)']),
    padYuantaRow(['費用名稱', feeName, '長度限50位中文字(必填)']),
    padYuantaRow(['期別', period, '長度限50位中文字(必填)']),
    padYuantaRow(['企業代號', YUANTA_COMPANY.companyCode, '必填(不要動)', '(總金額不要動)']),
    YUANTA_HEADERS,
    ...rows.map((row) =>
      padYuantaRow([
        row.code,
        row.name,
        row.address,
        String(row.total),
        dueDate,
        graceDate,
        period,
        message,
        note,
        String(row.transportFee),
        String(row.mealFee),
        row.selfFundedFee > 0 ? String(row.selfFundedFee) : '',
      ])
    ),
  ];
  return { name: '每月上傳資料', headers: [], rows: [], rawRows, headerRowIndexes: [6] };
}

export default async function FeesPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{
    month?: string;
    dueDate?: string;
    graceDate?: string;
    feeName?: string;
    message?: string;
    bankNote?: string;
  }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sp.month || defaultMonth;
  const period = periodFromMonth(month);
  const dueDateInput = sp.dueDate || defaultMonthDate(month, 25);
  const graceDateInput = sp.graceDate || defaultMonthDate(month, 30);
  const feeName = (sp.feeName || '三星樂智據點費用').trim();
  const message = (sp.message || YUANTA_DEFAULT_MESSAGE).trim();
  const bankNote = (sp.bankNote || YUANTA_DEFAULT_NOTE).trim();
  const bankDueDate = dateToBankText(dueDateInput);
  const bankGraceDate = dateToBankText(graceDateInput);
  const { start, end } = getMonthRange(month);

  const [records, elders, driverTrips] = await Promise.all([
    prisma.financeRecord.findMany({
      where: { siteId, date: { gte: start, lt: end } },
      orderBy: { date: 'desc' },
    }),
    prisma.elder.findMany({
      where: { siteId, isActive: true },
      select: {
        id: true,
        name: true,
        caseNumber: true,
        bankPaymentCode: true,
        paymentAddress: true,
        bd03Quota: true,
        welfareStatus: true,
      },
      orderBy: { name: 'asc' },
    }),
    prisma.driverTrip.findMany({
      where: {
        siteId,
        date: { gte: start, lt: end },
        notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
      },
      select: { elderId: true, direction: true, notes: true },
    }),
  ]);

  const income = records
    .filter((r) => r.type === 'income')
    .reduce((s, r) => s + Number(r.amount), 0);
  const expense = records
    .filter((r) => r.type === 'expense')
    .reduce((s, r) => s + Number(r.amount), 0);

  // group by category
  const incomeByCat: Record<string, number> = {};
  const expenseByCat: Record<string, number> = {};
  for (const r of records) {
    const target = r.type === 'income' ? incomeByCat : expenseByCat;
    target[r.category] = (target[r.category] || 0) + Number(r.amount);
  }
  const bd03TripCounts = countBd03Trips(driverTrips);
  const yuanta = buildYuantaChargeRows({ records, elders, message, note: bankNote });
  const yuantaErrors = yuanta.rows.flatMap((row) => row.errors);
  const yuantaSheet = buildYuantaSheet({
    feeName,
    period,
    dueDate: bankDueDate,
    graceDate: bankGraceDate,
    message,
    note: bankNote,
    rows: yuanta.rows,
  });
  const yuantaCanDownload = yuanta.rows.length > 0 && yuantaErrors.length === 0 && yuanta.unassignedRecords.length === 0;
  const bd03Rows = elders
    .map((elder) => {
      const tripCount = bd03TripCounts.get(elder.id) ?? 0;
      const used = calculateBd03Usage(tripCount, BD03_TRANSPORT_UNIT_FEE);
      const quota = elder.bd03Quota === null ? null : Number(elder.bd03Quota);
      const remaining = quota === null ? null : quota - used;
      const copay = tripCount * calculateTransportCopay(elder.welfareStatus, BD03_TRANSPORT_UNIT_FEE);
      return { elder, tripCount, used, quota, remaining, copay };
    })
    .filter((row) => row.tripCount > 0 || row.quota !== null);

  async function addIncomeAction(formData: FormData) {
    'use server';
    await createFinance(siteId, formData);
  }

  return (
    <div className="max-w-5xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-700 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <FileBarChart className="w-5 h-5 text-indigo-600" />
        月結報表
      </h1>

      <form className="mb-3 grid gap-2 rounded-xl bg-white p-4 shadow-sm md:grid-cols-3">
        <input
          type="month"
          name="month"
          aria-label="查詢月份"
          defaultValue={month}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <input
          type="date"
          name="dueDate"
          aria-label="超商繳款期限"
          defaultValue={dueDateInput}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <input
          type="date"
          name="graceDate"
          aria-label="超商寬限期限"
          defaultValue={graceDateInput}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <input
          name="feeName"
          aria-label="費用名稱"
          defaultValue={feeName}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <input
          name="message"
          aria-label="通訊欄"
          defaultValue={message}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <input
          name="bankNote"
          aria-label="備註"
          defaultValue={bankNote}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <button
          type="submit"
          className="rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30 md:col-span-3"
        >
          查詢 / 更新元大確認表
        </button>
      </form>

      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-xs text-gray-500">收入</div>
          <div className="text-lg font-bold text-emerald-700">${income.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-xs text-gray-500">支出</div>
          <div className="text-lg font-bold text-rose-600">${expense.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-xs text-gray-500">結餘</div>
          <div
            className={`text-lg font-bold ${
              income - expense >= 0 ? 'text-sky-600' : 'text-red-600'
            }`}
          >
            ${(income - expense).toLocaleString()}
          </div>
        </div>
      </div>

      <form action={addIncomeAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-700">新增收入</h2>
        <input type="hidden" name="type" value="income" />
        <div className="grid grid-cols-2 gap-3">
          <select
            name="category"
            aria-label="收入分類"
            required
            defaultValue=""
            className="bg-white px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="" disabled>
              分類…
            </option>
            {INCOME_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="number"
            name="amount"
            aria-label="收入金額"
            placeholder="金額…"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <input
          type="date"
          name="date"
          aria-label="收入日期"
          required
          defaultValue={`${month}-01`}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <input
          name="description"
          aria-label="收入備註"
          placeholder="備註（選填）…"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <button
          type="submit"
          className="w-full rounded-lg bg-emerald-600 py-2 text-sm font-medium text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500/40"
        >
          新增收入
        </button>
      </form>

      <div className="grid grid-cols-2 gap-3">
        <CategoryTable title="收入明細" items={incomeByCat} color="emerald" />
        <CategoryTable title="支出明細" items={expenseByCat} color="rose" />
      </div>

      <div className="mt-4 rounded-xl bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-gray-700">元大銀行每月上傳資料確認</h2>
            <p className="mt-1 text-xs text-gray-500">
              依元大範本固定輸出：交通費在前、餐費在後，自費活動費放入項目3；有紅字錯誤時請先回長者名單補齊資料。
            </p>
          </div>
          <ExcelDownloadButton
            filename={`元大上傳-${period}.xls`}
            sheets={[yuantaSheet]}
            disabled={!yuantaCanDownload}
            disabledReason="請先修正元大確認表錯誤"
            buttonText="下載元大上傳檔"
          />
        </div>
        <div className="mb-3 grid gap-3 text-sm md:grid-cols-4">
          <SummaryPill label="期別" value={period} />
          <SummaryPill label="繳款期限" value={bankDueDate} />
          <SummaryPill label="筆數" value={`${yuanta.rows.length} 筆`} />
          <SummaryPill label="總金額" value={`$${yuanta.rows.reduce((sum, row) => sum + row.total, 0).toLocaleString()}`} />
        </div>
        {yuanta.unassignedRecords.length > 0 && (
          <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            有 {yuanta.unassignedRecords.length} 筆收費缺少長者標記，未放入元大上傳檔。請確認是否為手動收入或需重新從快速登記產生。
          </div>
        )}
        {yuanta.rows.length === 0 ? (
          <p className="text-xs text-gray-500">本月尚無可上傳元大的長者餐費、交通費或自費活動費。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="text-xs text-gray-500">
                <tr className="border-b border-gray-100">
                  <th className="py-2">狀態</th>
                  <th>識別碼</th>
                  <th>姓名</th>
                  <th>地址</th>
                  <th className="text-right">交通費</th>
                  <th className="text-right">餐費</th>
                  <th className="text-right">項目3 自費</th>
                  <th className="text-right">總金額</th>
                  <th>檢核結果</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {yuanta.rows.map((row) => (
                  <tr key={row.elderId} className="align-top">
                    <td className="py-2">
                      {row.errors.length === 0 ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">可上傳</span>
                      ) : (
                        <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-700">需修正</span>
                      )}
                    </td>
                    <td className="font-mono text-xs text-gray-700">{row.code || '—'}</td>
                    <td className="font-medium text-gray-800">{row.name}</td>
                    <td className="max-w-[280px] text-gray-600">{row.address || '—'}</td>
                    <td className="text-right text-gray-700">${row.transportFee.toLocaleString()}</td>
                    <td className="text-right text-gray-700">${row.mealFee.toLocaleString()}</td>
                    <td className="text-right text-gray-700">${row.selfFundedFee.toLocaleString()}</td>
                    <td className="text-right font-semibold text-gray-900">${row.total.toLocaleString()}</td>
                    <td className={row.errors.length > 0 ? 'text-red-600' : 'text-emerald-700'}>
                      {row.errors.length > 0 ? row.errors.join('、') : '格式符合'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-gray-700">BD03 額度使用摘要</h2>
        {bd03Rows.length === 0 ? (
          <p className="text-xs text-gray-500">本月尚無 BD03 搭車紀錄。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs text-gray-500">
                <tr className="border-b border-gray-100">
                  <th className="py-2">長者</th>
                  <th>身份別</th>
                  <th className="text-right">額度</th>
                  <th className="text-right">趟次</th>
                  <th className="text-right">已扣</th>
                  <th className="text-right">剩餘</th>
                  <th className="text-right">交通自付</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {bd03Rows.map((row) => (
                  <tr key={row.elder.id}>
                    <td className="py-2 font-medium text-gray-800">{row.elder.name}</td>
                    <td className="text-gray-600">{getWelfareStatusLabel(row.elder.welfareStatus)}</td>
                    <td className="text-right text-gray-600">
                      {row.quota === null ? '未設定' : formatCurrency(row.quota)}
                    </td>
                    <td className="text-right text-gray-600">{row.tripCount}</td>
                    <td className="text-right text-gray-600">{formatCurrency(row.used)}</td>
                    <td
                      className={`text-right font-medium ${
                        row.remaining !== null && row.remaining < 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {row.remaining === null ? '—' : formatCurrency(row.remaining)}
                    </td>
                    <td className="text-right text-indigo-700">{formatCurrency(row.copay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function countBd03Trips(
  trips: {
    elderId: string | null;
    direction: string;
    notes: string | null;
  }[]
) {
  const tripCounts = new Map<string, number>();
  for (const trip of trips) {
    if (!trip.elderId) continue;
    if (trip.direction === 'pickup' || trip.direction === 'dropoff') {
      if (isQuickElderTransportTrip(trip.notes, trip.elderId, trip.direction)) {
        tripCounts.set(trip.elderId, (tripCounts.get(trip.elderId) ?? 0) + 1);
      }
    }
  }
  return tripCounts;
}

function CategoryTable({
  title,
  items,
  color,
}: {
  title: string;
  items: Record<string, number>;
  color: 'emerald' | 'rose';
}) {
  const entries = Object.entries(items).sort((a, b) => b[1] - a[1]);
  return (
    <div className="bg-white rounded-xl shadow-sm p-4">
      <h3 className="text-sm font-semibold text-gray-700 mb-2">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-xs text-gray-500">—</p>
      ) : (
        <ul className="space-y-1">
          {entries.map(([cat, sum]) => (
            <li key={cat} className="flex justify-between text-sm">
              <span className="text-gray-600">{cat}</span>
              <span className={color === 'emerald' ? 'text-emerald-700' : 'text-rose-600'}>
                ${sum.toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SummaryPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-gray-50 px-3 py-2">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="font-semibold text-gray-800">{value}</div>
    </div>
  );
}
