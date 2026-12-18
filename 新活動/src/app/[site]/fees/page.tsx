import Link from 'next/link';
import { ChevronDown, FileBarChart, Lock, Unlock, Send } from 'lucide-react';
import { ExcelDownloadButton, type ExcelSheet } from '@/components/ExcelDownloadButton';
import { BackLink } from '@/components/BackLink';
import { getSiteConfig } from '@/config/sites';
import { prisma } from '@/lib/prisma';
import {
  QUICK_AUTO_DRIVER_NOTE,
  findOrphanTransportIncome,
  buildLunchReconciliation,
  isQuickElderTransportTrip,
  stripQuickSystemMarkers,
} from '@/lib/quick-registration';
import { buildReconciliationMealSourceLabels } from '@/lib/meal-vendors';
import { buildMonthlyLunchSummary, type MonthlyLunchSummary } from '@/lib/lunch-summary';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03FullFareAmount,
  calculateBd03FullFareTripCount,
  calculateBd03QuotaUsage,
  calculateBd03RemainingQuota,
  calculateTransportChargeTotal,
  calculateTransportChargeTotalByTrip,
  normalizeWelfareStatusHistory,
  formatCurrency,
  getWelfareStatusLabel,
  isBd03OverQuota,
} from '@/lib/transport-billing';
import { formatDate, getMonthRange, todayTW } from '@/lib/utils';
import { getBd03QuotasForMonth } from '@/lib/bd03-quota-server';
import { MONTHLY_LOCK_SCOPES, canManageMonthlyLocks, formatMonthlyLockScopeLabel } from '@/lib/monthly-lock';
import { getActiveMonthlyLock } from '@/lib/monthly-lock-server';
import { BILLING_TX } from '@/lib/billing-lock';
import { requirePageUser } from '@/lib/session';
import { createFinance } from '../expense/actions';
import { getVisibleIncomeCategories } from '@/lib/expense-visibility';
import { IncomeForm, type IncomeFormState } from './IncomeForm';
import { lockMonthlyData, requestMonthlyLockedChange, unlockMonthlyData } from './monthly-lock-actions';

const YUANTA_COMPANY = {
  name: '社團法人宜蘭縣長期照護及社會福祉推廣協會',
  address: '宜蘭縣三星鄉大隱村三星路一段548號',
  phone: '03-9553227',
  companyCode: '38200',
};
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
  '外傭車資',
  '外傭餐費',
  '課程活動費（自費）',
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
  caregiverTransportFee: number;
  caregiverMealFee: number;
  selfFundedFee: number;
  total: number;
  errors: string[];
};

type FinanceSummaryRecord = {
  id: string;
  type: 'income' | 'expense';
  category: string;
  amount: unknown;
  date: Date;
  description: string | null;
  createdBy: string | null;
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

function getDefaultFeeName(siteName: string) {
  return `${siteName}費用`;
}

function getDefaultMessage(siteName: string) {
  return `${siteName}祝您佳節愉快(ﾉ>ω<)ﾉ`;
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

type YuantaCharge = Omit<YuantaChargeRow, 'elderId' | 'code' | 'name' | 'address' | 'total' | 'errors'>;

const YUANTA_CATEGORY_TO_CHARGE_FIELD = {
  交通自付額: 'transportFee',
  餐費收入: 'mealFee',
  外傭交通費: 'caregiverTransportFee',
  外傭餐費收入: 'caregiverMealFee',
  自費活動費: 'selfFundedFee',
} as const satisfies Record<string, keyof YuantaCharge>;

const YUANTA_CHARGE_CATEGORIES = Object.keys(YUANTA_CATEGORY_TO_CHARGE_FIELD);

function sumQuickTransportIncome(records: Array<{ category: string; amount: unknown; description: string | null }>, elderId: string) {
  return records
    .filter((record) => record.category === '交通自付額' && extractQuickElderId(record.description) === elderId)
    .reduce((sum, record) => sum + Number(record.amount || 0), 0);
}

function createEmptyYuantaCharge(): YuantaCharge {
  return {
    transportFee: 0,
    mealFee: 0,
    caregiverTransportFee: 0,
    caregiverMealFee: 0,
    selfFundedFee: 0,
  };
}

function buildYuantaChargeRows({
  records,
  elders,
  message,
  note,
  transportFeesByElderId,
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
  transportFeesByElderId: Map<string, number>;
}) {
  const elderMap = new Map(elders.map((elder) => [elder.id, elder]));
  const chargeMap = new Map<string, YuantaCharge>();
  const unassignedRecords: string[] = [];

  for (const [elderId, transportFee] of transportFeesByElderId.entries()) {
    if (!elderMap.has(elderId) || transportFee <= 0) continue;
    chargeMap.set(elderId, { ...createEmptyYuantaCharge(), transportFee });
  }

  for (const record of records) {
    if (!YUANTA_CHARGE_CATEGORIES.includes(record.category)) continue;
    if (record.category === '交通自付額') continue;
    const elderId = extractQuickElderId(record.description);
    if (!elderId || !elderMap.has(elderId)) {
      unassignedRecords.push(`${record.category} ${money(record.amount)}`);
      continue;
    }
    const field = YUANTA_CATEGORY_TO_CHARGE_FIELD[record.category as keyof typeof YUANTA_CATEGORY_TO_CHARGE_FIELD];
    const charge = chargeMap.get(elderId) ?? createEmptyYuantaCharge();
    // 逐筆不進位，最後才以每個欄位的合計進位，繳款金額才會和帳上合計一致。
    chargeMap.set(elderId, { ...charge, [field]: charge[field] + Number(record.amount || 0) });
  }

  const rows = [...chargeMap.entries()]
    .map(([elderId, raw]) => {
      const elder = elderMap.get(elderId);
      if (!elder) return null;
      const charge = Object.fromEntries(
        // 金額最多兩位小數：先消掉浮點累加誤差（501.4999…），再進位成元。
        Object.entries(raw).map(([field, amount]) => [field, money(Math.round(amount * 100) / 100)])
      ) as YuantaCharge;
      const row = {
        elderId,
        code: (elder.bankPaymentCode || elder.caseNumber || '').trim(),
        name: elder.name.trim(),
        address: (elder.paymentAddress || '').trim(),
        ...charge,
        total:
          charge.transportFee +
          charge.mealFee +
          charge.caregiverTransportFee +
          charge.caregiverMealFee +
          charge.selfFundedFee,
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
        row.caregiverTransportFee > 0 ? String(row.caregiverTransportFee) : '',
        row.caregiverMealFee > 0 ? String(row.caregiverMealFee) : '',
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
  const month = sp.month || todayTW().slice(0, 7);
  const siteName = getSiteConfig(siteId)?.name || '樂智據點';
  const period = periodFromMonth(month);
  const dueDateInput = sp.dueDate || defaultMonthDate(month, 25);
  const graceDateInput = sp.graceDate || defaultMonthDate(month, 30);
  const feeName = (sp.feeName || getDefaultFeeName(siteName)).trim();
  // 使用者清空的通訊欄與備註要維持空白，只有沒帶參數時才用預設文字。
  const message = (sp.message ?? getDefaultMessage(siteName)).trim();
  const bankNote = (sp.bankNote ?? YUANTA_DEFAULT_NOTE).trim();
  const bankDueDate = dateToBankText(dueDateInput);
  const bankGraceDate = dateToBankText(graceDateInput);
  const { start, end } = getMonthRange(month);

  const currentUser = await requirePageUser();
  // 繳款檔把收支、車趟、主檔、額度與月結組成同一個金額：要讀同一個快照，別人剛好在儲存時才不會只算到一半。
  const { records, siteElders, driverTrips, monthlyLock, allMealVendors, elders, bd03Quotas } = await prisma.$transaction(
    async (tx) => {
      const records = await tx.financeRecord.findMany({
        where: { siteId, date: { gte: start, lt: end } },
        orderBy: { date: 'desc' },
      });
      const siteElders = await tx.elder.findMany({
        where: { siteId },
        select: {
          id: true,
          isActive: true,
          name: true,
          caseNumber: true,
          bankPaymentCode: true,
          paymentAddress: true,
          bd03Quota: true,
          welfareStatus: true,
          welfareStatusHistory: true,
        },
        orderBy: { name: 'asc' },
      });
      const driverTrips = await tx.driverTrip.findMany({
        where: {
          siteId,
          date: { gte: start, lt: end },
          notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
        },
        select: { elderId: true, direction: true, notes: true, date: true },
      });
      const monthlyLock = await getActiveMonthlyLock(siteId, month, undefined, tx);
      // 含已停用廠商,確保舊資料的餐費核對仍能還原正確的廠商名稱。
      const allMealVendors = await tx.mealVendor.findMany({ where: { siteId }, select: { id: true, name: true } });
      // 依當月實際交易與車趟歸戶：本月有紀錄的結案者也要出現在摘要與繳款檔。
      const billedElderIds = new Set([
        ...records.map((record) => extractQuickElderId(record.description)),
        ...driverTrips.map((trip) => trip.elderId),
      ]);
      const elders = siteElders.filter((elder) => elder.isActive || billedElderIds.has(elder.id));
      const bd03Quotas = await getBd03QuotasForMonth(elders, month, tx);
      return { records, siteElders, driverTrips, monthlyLock, allMealVendors, elders, bd03Quotas };
    },
    { ...BILLING_TX, isolationLevel: 'RepeatableRead' }
  );
  const reconciliationMealSourceLabels = buildReconciliationMealSourceLabels(allMealVendors, siteId);

  const income = records
    .filter((r) => r.type === 'income')
    .reduce((s, r) => s + Number(r.amount), 0);
  const expense = records
    .filter((r) => r.type === 'expense')
    .reduce((s, r) => s + Number(r.amount), 0);
  const incomeRecords = records.filter((r) => r.type === 'income');
  const expenseRecords = records.filter((r) => r.type === 'expense');

  // group by category
  const incomeByCat: Record<string, number> = {};
  const expenseByCat: Record<string, number> = {};
  for (const r of records) {
    const target = r.type === 'income' ? incomeByCat : expenseByCat;
    target[r.category] = (target[r.category] || 0) + Number(r.amount);
  }
  const bd03TripCounts = countBd03Trips(driverTrips);
  const bd03TripDates = bd03TripDatesByElder(driverTrips);
  const bd03Rows = elders
    .map((elder) => {
      const tripCount = bd03TripCounts.get(elder.id) ?? 0;
      // 收支已月結鎖定的月份沿用鎖定當下的額度與身分別；只鎖其他範圍時帳本仍會重算，這裡要跟著現值。
      const financeLocked = monthlyLock?.scopes.includes('finance') ?? false;
      const basis = financeLocked ? monthlyLock?.billingBasis?.[elder.id] : undefined;
      const quota = basis ? basis.quota : bd03Quotas.get(elder.id) ?? null;
      // 鎖定快照只有單一身份別；沒鎖定時顯示「現在」的身份別（逐日計費見下面的 copay）。
      const welfareStatus = basis ? basis.welfareStatus : elder.welfareStatus;
      const used = calculateBd03QuotaUsage(quota, tripCount, BD03_TRANSPORT_UNIT_FEE);
      const remaining = calculateBd03RemainingQuota(quota, tripCount, BD03_TRANSPORT_UNIT_FEE);
      const isOverQuota = isBd03OverQuota(quota, tripCount, BD03_TRANSPORT_UNIT_FEE);
      const fullFareTrips = calculateBd03FullFareTripCount(
        quota,
        tripCount,
        BD03_TRANSPORT_UNIT_FEE
      );
      const fullFareAmount = calculateBd03FullFareAmount(
        quota,
        tripCount,
        BD03_TRANSPORT_UNIT_FEE
      );
      // 舊格式的收支月鎖沒有存計費依據：已結帳的金額以帳上為準，不能拿現值重算。
      // 沒鎖定時依每一趟實際日期分別算身份別再加總：同月中間切換身份別時，兩種算法會不一樣。
      const copay =
        financeLocked && !basis
          ? sumQuickTransportIncome(records, elder.id)
          : basis
            ? calculateTransportChargeTotal(welfareStatus, quota, tripCount, 0, BD03_TRANSPORT_UNIT_FEE)
            : calculateTransportChargeTotalByTrip({
                welfareStatus: elder.welfareStatus,
                welfareStatusHistory: normalizeWelfareStatusHistory(elder.welfareStatusHistory),
                quota,
                tripDates: bd03TripDates.get(elder.id) ?? [],
                unitFee: BD03_TRANSPORT_UNIT_FEE,
              });
      return { elder, welfareStatus, tripCount, used, quota, remaining, copay, isOverQuota, fullFareTrips, fullFareAmount };
    })
    .filter((row) => row.tripCount > 0 || row.quota !== null);
  const bd03TransportFeesByElderId = new Map(
    bd03Rows
      .filter((row) => row.tripCount > 0 && row.copay > 0)
      .map((row) => [row.elder.id, row.copay] as const)
  );
  const lunchReconciliationRows = buildLunchReconciliation(
    records.map((record) => ({
      id: record.id,
      type: record.type,
      category: record.category,
      amount: record.amount,
      date: record.date,
      description: record.description,
    })),
    reconciliationMealSourceLabels
  );
  const lunchWarningCount = lunchReconciliationRows.filter(
    (row) => row.status === 'mismatch' || row.status === 'missingPettyCash'
  ).length;
  const monthlyLunchSummary = buildMonthlyLunchSummary(
    incomeRecords,
    elders,
    reconciliationMealSourceLabels
  );
  const yuanta = buildYuantaChargeRows({
    records,
    elders,
    message,
    note: bankNote,
    transportFeesByElderId: bd03TransportFeesByElderId,
  });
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
  const orphanTransport = findOrphanTransportIncome(records, driverTrips);
  // 外傭車資直接取收入帳，有殘留就會多收；長者車資依車趟計算，殘留只影響收支帳。
  const hasOrphanCaregiverFee = orphanTransport.some((record) => record.category === '外傭交通費');
  const yuantaCanDownload =
    yuanta.rows.length > 0 && yuantaErrors.length === 0 && yuanta.unassignedRecords.length === 0 && !hasOrphanCaregiverFee;

  async function addIncomeAction(
    _prevState: IncomeFormState,
    formData: FormData
  ): Promise<IncomeFormState> {
    'use server';
    try {
      await createFinance(siteId, formData);
      return { status: 'success', message: '收入已新增' };
    } catch (error) {
      return {
        status: 'error',
        message: error instanceof Error ? error.message : '新增失敗，請稍後再試',
      };
    }
  }

  async function lockAction(formData: FormData) {
    'use server';
    await lockMonthlyData(siteId, formData);
  }

  async function unlockAction(formData: FormData) {
    'use server';
    await unlockMonthlyData(siteId, formData);
  }

  async function requestChangeAction(formData: FormData) {
    'use server';
    await requestMonthlyLockedChange(siteId, formData);
  }

  const canManageLock = canManageMonthlyLocks(currentUser.role);
  // 只列出這個角色實際送得出去的分類，避免選了才被拒絕。
  const visibleIncomeCategories = getVisibleIncomeCategories(currentUser.role);

  return (
    <div className="max-w-5xl mx-auto p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="mb-4 flex items-center gap-2 text-2xl font-bold text-gray-800">
        <FileBarChart className="w-5 h-5 text-indigo-600" />
        月結報表
      </h1>

      <form className="mb-4 grid gap-3 rounded-2xl bg-white p-5 shadow-sm md:grid-cols-3">
        <input
          type="month"
          name="month"
          aria-label="查詢月份"
          defaultValue={month}
          className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base"
        />
        <input
          type="date"
          name="dueDate"
          aria-label="超商繳款期限"
          defaultValue={dueDateInput}
          className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base"
        />
        <input
          type="date"
          name="graceDate"
          aria-label="超商寬限期限"
          defaultValue={graceDateInput}
          className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base"
        />
        <input
          name="feeName"
          aria-label="費用名稱"
          defaultValue={feeName}
          className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base"
        />
        <input
          name="message"
          aria-label="通訊欄"
          defaultValue={message}
          className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base"
        />
        <input
          name="bankNote"
          aria-label="備註"
          defaultValue={bankNote}
          className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base"
        />
        <button
          type="submit"
          className="min-h-11 rounded-xl border bg-white px-4 py-2 text-base font-semibold hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30 md:col-span-3"
        >
          查詢 / 更新元大確認表
        </button>
      </form>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FinanceSummaryCard title="收入" total={income} records={incomeRecords} color="emerald" mode="income" />
        <FinanceSummaryCard title="支出" total={expense} records={expenseRecords} color="rose" mode="expense" />
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-base text-gray-500">結餘</div>
          <div
            className={`text-2xl font-bold ${
              income - expense >= 0 ? 'text-sky-600' : 'text-red-600'
            }`}
          >
            ${(income - expense).toLocaleString()}
          </div>
        </div>
      </div>

      <MonthlyLockPanel
        month={month}
        monthlyLock={monthlyLock}
        canManageLock={canManageLock}
        lockAction={lockAction}
        unlockAction={unlockAction}
        requestChangeAction={requestChangeAction}
      />

      <IncomeForm
        action={addIncomeAction}
        categories={visibleIncomeCategories}
        defaultDate={`${month}-01`}
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <CategoryTable title="收入明細" items={incomeByCat} color="emerald" />
        <CategoryTable title="支出明細" items={expenseByCat} color="rose" />
      </div>

      <MonthlyLunchSummaryCard summary={monthlyLunchSummary} />

      <div className="mt-4 rounded-xl bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">餐點來源鉤稽</h2>
            <p className="mt-1 text-base text-gray-600">
              依快速登記的長者餐／外傭餐來源份數，對照支出端「便當餐費」備註份數；若不同店家或不同單價，請拆成不同筆支出。據點自購不要求便當店支出，改提醒核對零用金、材料或雜支。
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-sm font-semibold ${
              lunchWarningCount > 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {lunchWarningCount > 0 ? `${lunchWarningCount} 筆需核對` : '份數正常'}
          </span>
        </div>
        {lunchReconciliationRows.length === 0 ? (
          <p className="text-base text-gray-500">
            本月尚無快速登記餐點來源資料。請先在「廠商管理」設定長餐／外餐廠商，
            再到快速登記勾選用餐並選擇廠商或據點自購。
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-base">
              <thead className="text-sm text-gray-600">
                <tr className="border-b border-gray-100">
                  <th className="py-2">日期</th>
                  <th>來源</th>
                  <th className="text-right">快速登記份數</th>
                  <th className="text-right">支出份數</th>
                  <th className="text-right">支出金額</th>
                  <th>鉤稽結果</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {lunchReconciliationRows.map((row) => (
                  <tr key={`${row.date}-${row.source}`} className="align-top">
                    <td className="py-2 font-medium text-gray-800">{row.date}</td>
                    <td className="text-gray-700">{row.sourceLabel}</td>
                    <td className="text-right text-gray-700">{row.quickCount}</td>
                    <td className="text-right text-gray-700">{row.source === 'selfPurchase' ? '—' : row.expenseCount}</td>
                    <td className="text-right text-gray-700">{row.expenseAmount > 0 ? `$${row.expenseAmount.toLocaleString()}` : '—'}</td>
                    <td className={row.status === 'mismatch' || row.status === 'missingPettyCash' ? 'text-red-600' : 'text-emerald-700'}>
                      {row.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-xl bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">元大銀行每月上傳資料確認</h2>
            <p className="mt-1 text-base text-gray-600">
              依元大範本固定輸出：交通費、餐費、外傭車資、外傭餐費、課程活動費（自費）；其中交通費會直接套用下方 BD03 額度使用摘要的交通自付金額。有紅字錯誤時請先回長者名單補齊資料。
            </p>
          </div>
          <ExcelDownloadButton
            filename={`元大上傳-${period}.xls`}
            sheets={[yuantaSheet]}
            disabled={!yuantaCanDownload}
            disabledReason="請先修正元大確認表錯誤"
            buttonText="下載元大上傳檔"
            audit={{
              siteId,
              targetType: 'finance.yuanta_upload_excel',
              targetId: period,
              metadata: { period, rowCount: yuanta.rows.length },
            }}
          />
        </div>
        <div className="mb-3 grid gap-3 text-base md:grid-cols-4">
          <SummaryPill label="期別" value={period} />
          <SummaryPill label="繳款期限" value={bankDueDate} />
          <SummaryPill label="筆數" value={`${yuanta.rows.length} 筆`} />
          <SummaryPill label="總金額" value={`$${yuanta.rows.reduce((sum, row) => sum + row.total, 0).toLocaleString()}`} />
        </div>
        {orphanTransport.length > 0 && (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-base text-amber-800">
            <p>
              有 {orphanTransport.length} 筆快速登記交通收入找不到對應車趟
              {hasOrphanCaregiverFee ? '，其中外傭交通費會讓繳款檔多收，處理前暫停下載' : ''}。
              請到快速登記該日期，勾回該趟接送並儲存，再取消勾選儲存一次。該週司機已確認薪資而無法勾回時，把該長者任一欄位改一下再改回後儲存。
            </p>
            <ul className="mt-1 text-sm">
              {orphanTransport.map((record) => {
                const elderName = siteElders.find((elder) => elder.id === extractQuickElderId(record.description))?.name;
                const date = formatDate(record.date);
                return (
                  <li key={record.id}>
                    <Link href={`/${siteId}/quick?date=${date}`} className="underline">
                      {date} {elderName} {record.category} ${money(record.amount)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {yuanta.unassignedRecords.length > 0 && (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-base text-amber-800">
            有 {yuanta.unassignedRecords.length} 筆收費缺少長者標記，未放入元大上傳檔。請確認是否為手動收入或需重新從快速登記產生。
          </div>
        )}
        {yuanta.rows.length === 0 ? (
          <p className="text-base text-gray-500">本月尚無可上傳元大的長者餐費、交通費、外傭車資、外傭餐費或課程活動費（自費）。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-base">
              <thead className="text-sm text-gray-600">
                <tr className="border-b border-gray-100">
                  <th className="py-2">狀態</th>
                  <th>識別碼</th>
                  <th>姓名</th>
                  <th>地址</th>
                  <th className="text-right">交通費</th>
                  <th className="text-right">餐費</th>
                  <th className="text-right">外傭車資</th>
                  <th className="text-right">外傭餐費</th>
                  <th className="text-right">課程活動費（自費）</th>
                  <th className="text-right">總金額</th>
                  <th>檢核結果</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {yuanta.rows.map((row) => (
                  <tr key={row.elderId} className="align-top">
                    <td className="py-2">
                      {row.errors.length === 0 ? (
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700">可上傳</span>
                      ) : (
                        <span className="rounded-full bg-red-50 px-3 py-1 text-sm font-semibold text-red-700">需修正</span>
                      )}
                    </td>
                    <td className="font-mono text-sm text-gray-700">{row.code || '—'}</td>
                    <td className="font-medium text-gray-800">{row.name}</td>
                    <td className="max-w-[280px] text-gray-600">{row.address || '—'}</td>
                    <td className="text-right text-gray-700">${row.transportFee.toLocaleString()}</td>
                    <td className="text-right text-gray-700">${row.mealFee.toLocaleString()}</td>
                    <td className="text-right text-gray-700">${row.caregiverTransportFee.toLocaleString()}</td>
                    <td className="text-right text-gray-700">${row.caregiverMealFee.toLocaleString()}</td>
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
        <h2 className="mb-3 text-lg font-semibold text-gray-800">BD03 額度使用摘要</h2>
        {bd03Rows.length === 0 ? (
          <p className="text-base text-gray-500">本月尚無 BD03 搭車紀錄。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-base">
              <thead className="text-sm text-gray-600">
                <tr className="border-b border-gray-100">
                  <th className="py-2">長者</th>
                  <th>身份別</th>
                  <th className="text-right">額度</th>
                  <th className="text-right">趟次</th>
                  <th className="text-right">已扣</th>
                  <th className="text-right">剩餘</th>
                  <th className="text-right">額度後自費趟數</th>
                  <th className="text-right">額度後自費金額</th>
                  <th className="text-right">交通自付</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {bd03Rows.map((row) => (
                  <tr key={row.elder.id}>
                    <td className="py-2 font-medium text-gray-800">{row.elder.name}</td>
                    <td className="text-gray-600">{getWelfareStatusLabel(row.welfareStatus)}</td>
                    <td className="text-right text-gray-600">
                      {row.quota === null ? '未設定' : formatCurrency(row.quota)}
                    </td>
                    <td className="text-right text-gray-600">{row.tripCount}</td>
                    <td className="text-right text-gray-600">{formatCurrency(row.used)}</td>
                    <td
                      className={`text-right font-medium ${
                        row.isOverQuota ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {row.remaining === null ? '—' : formatCurrency(row.remaining)}
                    </td>
                    <td className={row.fullFareTrips > 0 ? 'text-right font-semibold text-red-600' : 'text-right text-gray-500'}>
                      {row.fullFareTrips}
                    </td>
                    <td className={row.fullFareAmount > 0 ? 'text-right font-semibold text-red-600' : 'text-right text-gray-500'}>
                      {formatCurrency(row.fullFareAmount)}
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

/** 和 countBd03Trips 篩選條件相同，但留下每一趟的日期，供逐日計費使用。 */
function bd03TripDatesByElder(
  trips: {
    elderId: string | null;
    direction: string;
    notes: string | null;
    date: Date;
  }[]
) {
  const tripDates = new Map<string, string[]>();
  for (const trip of trips) {
    if (!trip.elderId) continue;
    if (trip.direction === 'pickup' || trip.direction === 'dropoff') {
      if (isQuickElderTransportTrip(trip.notes, trip.elderId, trip.direction)) {
        const dates = tripDates.get(trip.elderId) ?? [];
        dates.push(formatDate(trip.date));
        tripDates.set(trip.elderId, dates);
      }
    }
  }
  return tripDates;
}

function MonthlyLockPanel({
  month,
  monthlyLock,
  canManageLock,
  lockAction,
  unlockAction,
  requestChangeAction,
}: {
  month: string;
  monthlyLock: Awaited<ReturnType<typeof getActiveMonthlyLock>>;
  canManageLock: boolean;
  lockAction: (formData: FormData) => Promise<void>;
  unlockAction: (formData: FormData) => Promise<void>;
  requestChangeAction: (formData: FormData) => Promise<void>;
}) {
  return (
    <section className="mb-4 rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-base font-semibold text-indigo-700">
            {monthlyLock ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
            {monthlyLock ? `${month} 已月結鎖定` : `${month} 尚未鎖定`}
          </div>
          <h2 className="mt-3 text-xl font-bold text-gray-900">月結鎖定與修改審核</h2>
          <p className="mt-1 text-base text-gray-600">
            鎖定後，該月份的活動紀錄、快速登錄、收支費用與司機趟次不可直接新增、修改或刪除；如需異動，請送出修改申請。
          </p>
          {monthlyLock ? (
            <div className="mt-3 rounded-xl bg-indigo-50 px-4 py-3 text-base text-indigo-900">
              <div>鎖定人：{monthlyLock.lockedBy || '未記錄'}</div>
              <div>鎖定時間：{todayTW(monthlyLock.createdAt)}</div>
              <div>鎖定範圍：{monthlyLock.scopes.map(formatMonthlyLockScopeLabel).join('、')}</div>
              {monthlyLock.note ? <div>備註：{monthlyLock.note}</div> : null}
            </div>
          ) : null}
        </div>

        {canManageLock ? (
          monthlyLock ? (
            <form action={unlockAction} className="min-w-[220px] space-y-2">
              <input type="hidden" name="month" value={month} />
              <input
                name="reason"
                placeholder="解除原因"
                className="w-full rounded-xl border border-gray-300 px-3 py-3 text-base"
              />
              <button
                type="submit"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-base font-semibold text-red-700 hover:bg-red-100"
              >
                <Unlock className="h-4 w-4" />
                管理員解除鎖定
              </button>
            </form>
          ) : (
            <form action={lockAction} className="min-w-[220px] space-y-2">
              <input type="hidden" name="month" value={month} />
              <div className="grid gap-2 text-base text-gray-700">
                {MONTHLY_LOCK_SCOPES.map((scope) => (
                  <label key={scope} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 px-3 py-2">
                    <input type="checkbox" name="scopes" value={scope} defaultChecked />
                    {formatMonthlyLockScopeLabel(scope)}
                  </label>
                ))}
              </div>
              <input
                name="note"
                placeholder="鎖定備註，例如：月報已送出"
                className="w-full rounded-xl border border-gray-300 px-3 py-3 text-base"
              />
              <button
                type="submit"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-base font-semibold text-white hover:bg-indigo-700"
              >
                <Lock className="h-4 w-4" />
                鎖定本月資料
              </button>
            </form>
          )
        ) : null}
      </div>

      {monthlyLock ? (
        <form action={requestChangeAction} className="mt-4 grid gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 md:grid-cols-[160px_1fr_auto]">
          <input type="hidden" name="month" value={month} />
          <select name="scope" defaultValue="finance" className="rounded-xl border border-amber-200 bg-white px-3 py-3 text-base">
            {monthlyLock.scopes.map((scope) => (
              <option key={scope} value={scope}>
                {formatMonthlyLockScopeLabel(scope)}
              </option>
            ))}
          </select>
          <input
            name="reason"
            required
            placeholder="說明需要修改的資料與原因，例如：4/12 餐費誤登，需要修正金額"
            className="rounded-xl border border-amber-200 bg-white px-3 py-3 text-base"
          />
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-base font-semibold text-white hover:bg-amber-700"
          >
            <Send className="h-4 w-4" />
            送出修改申請
          </button>
        </form>
      ) : null}
    </section>
  );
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
      <h3 className="mb-2 text-lg font-semibold text-gray-800">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-base text-gray-500">—</p>
      ) : (
        <ul className="space-y-1">
          {entries.map(([cat, sum]) => (
            <li key={cat} className="flex justify-between gap-3 text-base">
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

function FinanceSummaryCard({
  title,
  total,
  records,
  color,
  mode,
}: {
  title: string;
  total: number;
  records: FinanceSummaryRecord[];
  color: 'emerald' | 'rose';
  mode: 'income' | 'expense';
}) {
  const amountClass = color === 'emerald' ? 'text-emerald-700' : 'text-rose-600';
  const detailBorderClass =
    color === 'emerald' ? 'border-emerald-100 bg-emerald-50/40' : 'border-rose-100 bg-rose-50/40';
  const dateGroups = Array.from(
    records.reduce(
      (groups, record) => {
        const dateLabel = formatDate(record.date);
        const current = groups.get(dateLabel) ?? {
          dateLabel,
          total: 0,
          records: [] as FinanceSummaryRecord[],
        };
        current.total += Number(record.amount);
        current.records.push(record);
        groups.set(dateLabel, current);
        return groups;
      },
      new Map<string, { dateLabel: string; total: number; records: FinanceSummaryRecord[] }>()
    ).values()
  ).sort((a, b) => b.dateLabel.localeCompare(a.dateLabel));

  const groupedByDate = dateGroups.map((group) => ({
    ...group,
    categories: Array.from(
      group.records.reduce(
        (categoryMap, record) => {
          const category = getFinanceDisplayCategory(record, mode);
          const current = categoryMap.get(category) ?? {
            category,
            total: 0,
            records: [] as FinanceSummaryRecord[],
          };
          current.total += Number(record.amount);
          current.records.push(record);
          categoryMap.set(category, current);
          return categoryMap;
        },
        new Map<string, { category: string; total: number; records: FinanceSummaryRecord[] }>()
      ).values()
    ).sort(
      (a, b) =>
        getFinanceCategoryOrder(a.category, mode) - getFinanceCategoryOrder(b.category, mode) ||
        b.total - a.total
    ),
  }));

  for (const dateGroup of groupedByDate) {
    for (const categoryGroup of dateGroup.categories) {
      categoryGroup.records.sort((a, b) => {
        const descriptionA = formatFinanceRecordDescription(a.description);
        const descriptionB = formatFinanceRecordDescription(b.description);
        return descriptionA.localeCompare(descriptionB, 'zh-Hant');
      });
    }
  }

  return (
    <details className="group overflow-hidden rounded-xl bg-white shadow-sm">
      <summary className="cursor-pointer list-none p-4 hover:bg-gray-50">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-base text-gray-500">{title}</div>
            <div className={`text-2xl font-bold ${amountClass}`}>${total.toLocaleString()}</div>
            <div className="mt-1 text-xs font-medium text-gray-400">
              點一下查看 {groupedByDate.length} 天／{records.length} 筆明細
            </div>
          </div>
          <ChevronDown className="mt-1 h-5 w-5 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
        </div>
      </summary>
      <div className={`border-t p-3 ${detailBorderClass}`}>
        {records.length === 0 ? (
          <p className="text-sm text-gray-500">本月沒有明細。</p>
        ) : (
          <div className="space-y-2">
            {groupedByDate.map((dateGroup) => (
              <details
                key={dateGroup.dateLabel}
                className="group/date overflow-hidden rounded-lg border border-white/80 bg-white"
              >
                <summary className="cursor-pointer list-none px-3 py-2 hover:bg-gray-50">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open/date:rotate-180" />
                        <span className="font-medium text-gray-800">{formatMonthDay(dateGroup.dateLabel)}</span>
                      </div>
                      <div className="mt-1 pl-6 text-xs text-gray-400">
                        {dateGroup.categories.length} 類明細
                      </div>
                    </div>
                    <span className={`text-sm font-semibold ${amountClass}`}>
                      ${dateGroup.total.toLocaleString()}
                    </span>
                  </div>
                </summary>
                <div className="space-y-2 border-t border-gray-100 bg-gray-50/60 p-2">
                  {dateGroup.categories.map((categoryGroup) => (
                    <details
                      key={`${dateGroup.dateLabel}-${categoryGroup.category}`}
                      className="group/category overflow-hidden rounded-lg border border-white/80 bg-white"
                    >
                      <summary className="cursor-pointer list-none px-3 py-2 hover:bg-gray-50">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm">
                              <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition-transform group-open/category:rotate-180" />
                              <span className="font-medium text-gray-800">{categoryGroup.category}</span>
                            </div>
                            <div className="mt-1 pl-6 text-xs text-gray-400">
                              {categoryGroup.records.length} 筆明細
                            </div>
                          </div>
                          <span className={`text-sm font-semibold ${amountClass}`}>
                            ${categoryGroup.total.toLocaleString()}
                          </span>
                        </div>
                      </summary>
                      <div className="space-y-2 border-t border-gray-100 bg-gray-50/60 p-2">
                        {categoryGroup.records.map((record) => (
                          <div key={record.id} className="rounded-lg border border-white/80 bg-white px-3 py-2">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-xs text-gray-600">
                                  {formatFinanceRecordDescription(record.description)}
                                </div>
                                <div className="mt-1 text-xs text-gray-400">
                                  來源：{record.createdBy || '未記錄'}
                                </div>
                              </div>
                              <span className={`text-sm font-semibold ${amountClass}`}>
                                ${Number(record.amount).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

function MonthlyLunchSummaryCard({ summary }: { summary: MonthlyLunchSummary }) {
  return (
    <details className="group mt-4 overflow-hidden rounded-xl bg-white shadow-sm">
      <summary className="cursor-pointer list-none p-4 hover:bg-gray-50">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-base text-gray-500">本月便當總數</div>
            <div className="text-2xl font-bold text-amber-700">{summary.total} 份</div>
            <div className="mt-1 text-xs font-medium text-gray-400">
              點一下依週次展開，可再展開每日長者／外傭便當明細
            </div>
            {summary.vendors.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {summary.vendors.map((vendor) => (
                  <span
                    key={vendor.source}
                    className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800"
                  >
                    {vendor.label} {vendor.count} 份
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <ChevronDown className="mt-1 h-5 w-5 shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
        </div>
      </summary>
      <div className="border-t border-amber-100 bg-amber-50/40 p-3">
        {summary.weeks.length === 0 ? (
          <p className="text-sm text-gray-500">本月尚無快速登記便當資料。</p>
        ) : (
          <div className="space-y-2">
            {summary.weeks.map((week) => (
              <details key={week.week} className="group/week rounded-lg bg-white p-3">
                <summary className="flex cursor-pointer list-none items-center justify-between">
                  <span className="text-sm font-semibold text-gray-700">{week.weekLabel}</span>
                  <span className="flex items-center gap-2 text-sm text-gray-500">
                    {week.total} 份
                    <ChevronDown className="h-4 w-4 text-gray-400 transition-transform group-open/week:rotate-180" />
                  </span>
                </summary>
                <div className="mt-2 space-y-2 border-t border-gray-100 pt-2">
                  <div className="flex flex-wrap gap-1.5">
                    {week.vendors.map((vendor) => (
                      <span
                        key={vendor.source}
                        className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600"
                      >
                        {vendor.label} {vendor.count} 份
                      </span>
                    ))}
                  </div>
                  {week.days.map((day) => (
                    <details key={day.date} className="group/day rounded-lg bg-gray-50 px-3 py-2">
                      <summary className="flex cursor-pointer list-none items-center justify-between">
                        <span className="text-sm text-gray-700">{formatMonthDay(day.date)}</span>
                        <span className="flex items-center gap-2 text-sm text-gray-500">
                          {day.total} 份
                          <ChevronDown className="h-3.5 w-3.5 text-gray-400 transition-transform group-open/day:rotate-180" />
                        </span>
                      </summary>
                      <div className="mt-2 border-t border-gray-200 pt-2">
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {day.vendors.map((vendor) => (
                            <span
                              key={vendor.source}
                              className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
                            >
                              {vendor.label} {vendor.count} 份
                            </span>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                        {day.details.map((detail, index) => (
                          <span
                            key={`${detail.elderId}-${detail.mealType}-${index}`}
                            className="rounded-full bg-white px-2 py-1 text-xs font-medium text-gray-700 shadow-sm"
                          >
                            {detail.elderName}
                            <span className={detail.mealType === 'caregiver' ? 'ml-1 text-cyan-600' : 'ml-1 text-teal-600'}>
                              （{detail.mealType === 'caregiver' ? '外傭餐' : '長者餐'}）
                            </span>
                            <span className="ml-1 text-gray-400">{detail.vendorLabel}</span>
                          </span>
                        ))}
                        </div>
                      </div>
                    </details>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}

function getFinanceDisplayCategory(record: FinanceSummaryRecord, mode: 'income' | 'expense') {
  if (mode === 'income') {
    if (record.category === '餐費收入' || record.category === '外傭餐費收入') return '餐費';
    if (record.category === '交通自付額' || record.category === '外傭交通費') return '交通費';
    if (record.category === '自費活動費') return '自費參與';
  }
  return record.category;
}

function getFinanceCategoryOrder(category: string, mode: 'income' | 'expense') {
  if (mode === 'income') {
    const orderMap: Record<string, number> = {
      餐費: 1,
      交通費: 2,
      自費參與: 3,
    };
    return orderMap[category] ?? 99;
  }
  return 99;
}

function formatMonthDay(dateLabel: string) {
  return dateLabel.slice(5).replace('-', '/');
}

function formatFinanceRecordDescription(description: string | null) {
  const cleaned = stripQuickSystemMarkers(description);
  if (!cleaned) return '—';
  return cleaned.replace(/^\d{4}-\d{2}-\d{2}\s*/, '');
}

function SummaryPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-gray-50 px-3 py-2">
      <div className="text-sm text-gray-500">{label}</div>
      <div className="text-base font-semibold text-gray-800">{value}</div>
    </div>
  );
}
