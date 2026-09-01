import { revalidatePath } from 'next/cache';
import { ChevronDown, Info, Wallet, Trash2, UtensilsCrossed } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { BackLink } from '@/components/BackLink';
import { requireUser } from '@/lib/session';
import { canManageAllExpenseCategories, getVisibleExpenseCategories } from '@/lib/expense-visibility';
import {
  calculateCashFlowBalance,
  getPreviousMonthKey,
  summarizeCashBalance,
} from '@/lib/cash-balance';
import { canManageMonthlyLocks } from '@/lib/monthly-lock';
import { formatDate, getMonthRange, todayTW } from '@/lib/utils';
import { createFinance, deleteFinance } from './actions';
import {
  QUICK_AUTO_CREATED_BY,
  QUICK_AUTO_DRIVER_NOTE,
  getQuickMealSourceLabels,
  stripQuickSystemMarkers,
} from '@/lib/quick-registration';

export default async function ExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const [{ site: siteId }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sp.month || defaultMonth;
  const { start, end } = getMonthRange(month);
  const canViewAllExpenses = canManageAllExpenseCategories(user.role);
  const visibleExpenseCategories = getVisibleExpenseCategories(user.role);
  const mealSourceLabels = getQuickMealSourceLabels(siteId);
  const previousMonth = getPreviousMonthKey(month);

  const [records, driverTrips, mealRecords, previousRecords, currentSnapshot, snapshotHistory, mealVendors] = await Promise.all([
    prisma.financeRecord.findMany({
      where: {
        siteId,
        type: canViewAllExpenses ? 'expense' : undefined,
        category: canViewAllExpenses ? undefined : { in: visibleExpenseCategories },
        date: { gte: start, lt: end },
      },
      orderBy: { date: 'desc' },
    }),
    canViewAllExpenses
      ? prisma.driverTrip.findMany({
          where: {
            siteId,
            date: { gte: start, lt: end },
            notes: { startsWith: QUICK_AUTO_DRIVER_NOTE },
          },
          include: { elder: { select: { name: true } } },
          orderBy: [{ date: 'desc' }, { createdAt: 'asc' }],
        })
      : Promise.resolve([]),
    canViewAllExpenses
      ? prisma.financeRecord.findMany({
          where: {
            siteId,
            createdBy: QUICK_AUTO_CREATED_BY,
            category: { in: ['餐費收入', '外傭餐費收入'] },
            date: { gte: start, lt: end },
          },
          select: { date: true, category: true },
          orderBy: { date: 'asc' },
        })
      : Promise.resolve([]),
    !canViewAllExpenses
      ? prisma.financeRecord.findMany({
          where: {
            siteId,
            category: { in: visibleExpenseCategories },
            date: { lt: start },
          },
          select: { type: true, amount: true },
        })
      : Promise.resolve([]),
    !canViewAllExpenses
      ? prisma.financeMonthSnapshot.findUnique({
          where: { siteId_month: { siteId, month } },
          select: {
            month: true,
            openingBalance: true,
            incomeTotal: true,
            expenseTotal: true,
            closingBalance: true,
            note: true,
            createdBy: true,
            createdAt: true,
            updatedAt: true,
          },
        })
      : Promise.resolve(null),
    !canViewAllExpenses
      ? prisma.financeMonthSnapshot.findMany({
          where: { siteId },
          orderBy: { month: 'desc' },
          take: 6,
          select: {
            month: true,
            openingBalance: true,
            incomeTotal: true,
            expenseTotal: true,
            closingBalance: true,
            note: true,
            createdBy: true,
            createdAt: true,
            updatedAt: true,
          },
        })
      : Promise.resolve([]),
    prisma.mealVendor.findMany({
      where: { siteId, isActive: true },
      select: { name: true },
      orderBy: { name: 'asc' },
    }),
  ]);
  const lunchVendorNames = [...new Set(mealVendors.map((vendor) => vendor.name))];

  // 依日期分組統計用餐份數
  const mealByDate = new Map<string, { elder: number; caregiver: number }>();
  for (const r of mealRecords) {
    const key = r.date.toISOString().split('T')[0];
    const cur = mealByDate.get(key) ?? { elder: 0, caregiver: 0 };
    if (r.category === '餐費收入') cur.elder += 1;
    else cur.caregiver += 1;
    mealByDate.set(key, cur);
  }
  const mealDays = [...mealByDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  const mealTotalElder = mealDays.reduce((s, [, v]) => s + v.elder, 0);
  const mealTotalCaregiver = mealDays.reduce((s, [, v]) => s + v.caregiver, 0);
  const driverTripsByDate = new Map<
    string,
    Array<{
      id: string;
      elderName: string | null;
      direction: string;
      fee: number;
      isCaregiver: boolean;
    }>
  >();
  for (const trip of driverTrips) {
    const key = formatDate(trip.date);
    const existing = driverTripsByDate.get(key) ?? [];
    existing.push({
      id: trip.id,
      elderName: trip.elder?.name ?? null,
      direction: trip.direction,
      fee: Number(trip.fee ?? 0),
      isCaregiver: trip.notes?.includes('外傭') ?? false,
    });
    driverTripsByDate.set(key, existing);
  }

  const totalIncome = records
    .filter((record) => record.type === 'income')
    .reduce((sum, record) => sum + Number(record.amount), 0);
  const totalExpense = records
    .filter((record) => record.type === 'expense')
    .reduce((sum, record) => sum + Number(record.amount), 0);
  const total = records.reduce((sum, r) => sum + Number(r.amount), 0);
  // ponytail: zero cash just rolls previous months forward and adds the current month's net change.
  const openingBalance = canViewAllExpenses
    ? 0
    : currentSnapshot
      ? Number(currentSnapshot.openingBalance)
      : calculateCashFlowBalance(previousRecords);
  const cashSummary = canViewAllExpenses
    ? null
    : summarizeCashBalance(openingBalance, records);
  const closingBalance = canViewAllExpenses ? totalIncome - totalExpense : cashSummary!.closingBalance;
  const canSaveSnapshot = !canViewAllExpenses && canManageMonthlyLocks(user.role);
  const snapshotStatus = currentSnapshot ? `已存 ${currentSnapshot.updatedAt.toLocaleString('zh-TW')}` : '尚未建立';

  async function addAction(formData: FormData) {
    'use server';
    await createFinance(siteId, formData);
  }

  async function saveSnapshotAction() {
    'use server';
    const user = await requireUser();
    if (!canManageMonthlyLocks(user.role)) throw new Error('只有管理員可以建立零用金結轉');
    if (canViewAllExpenses) throw new Error('支出總覽不需要建立零用金結轉');

    const livePreviousSnapshot = await prisma.financeMonthSnapshot.findUnique({
      where: { siteId_month: { siteId, month: previousMonth } },
      select: { closingBalance: true },
    });
    const livePreviousRecords = await prisma.financeRecord.findMany({
      where: {
        siteId,
        category: { in: visibleExpenseCategories },
        date: { lt: start },
      },
      select: { type: true, amount: true },
    });
    const liveOpeningBalance = livePreviousSnapshot
      ? Number(livePreviousSnapshot.closingBalance)
      : calculateCashFlowBalance(livePreviousRecords);
    const liveRecords = await prisma.financeRecord.findMany({
      where: {
        siteId,
        category: { in: visibleExpenseCategories },
        date: { gte: start, lt: end },
      },
      select: { type: true, amount: true },
    });
    const liveSummary = summarizeCashBalance(liveOpeningBalance, liveRecords);

    await prisma.financeMonthSnapshot.upsert({
      where: { siteId_month: { siteId, month } },
      create: {
        siteId,
        month,
        openingBalance: liveSummary.openingBalance,
        incomeTotal: liveSummary.incomeTotal,
        expenseTotal: liveSummary.expenseTotal,
        closingBalance: liveSummary.closingBalance,
        note: '零用金月結結轉',
        createdBy: user.name,
      },
      update: {
        openingBalance: liveSummary.openingBalance,
        incomeTotal: liveSummary.incomeTotal,
        expenseTotal: liveSummary.expenseTotal,
        closingBalance: liveSummary.closingBalance,
        note: '零用金月結結轉',
        createdBy: user.name,
      },
    });

    revalidatePath(`/${siteId}/expense`);
    revalidatePath(`/${siteId}/fees`);
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <BackLink href={`/${siteId}`} className="mb-4">返回</BackLink>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Wallet className="w-5 h-5 text-emerald-600" />
        {canViewAllExpenses ? '支出登記' : '零用金登記'}
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        {!canViewAllExpenses ? (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/70 p-3 text-sm text-emerald-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <div className="font-semibold">據點帳號目前僅顯示零用金</div>
              <div className="mt-1 text-xs text-emerald-700">
                可在這裡登記零用金收入與支出，系統會自動沿用上月結餘；薪資、房租等其他項目仍僅限超級管理者／財務帳號查看與登記。
              </div>
            </div>
          </div>
        ) : null}
        <div className={`grid gap-3 ${canViewAllExpenses ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'}`}>
          {canViewAllExpenses ? (
            <>
              <input type="hidden" name="type" value="expense" />
              <select
                name="category"
                required
                defaultValue=""
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="" disabled>
                  分類…
                </option>
                {visibleExpenseCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <select
                name="type"
                defaultValue="expense"
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="expense">零用金支出</option>
                <option value="income">零用金收入</option>
              </select>
              <input type="hidden" name="category" value="零用金" />
              <div className="px-3 py-2 border border-emerald-200 rounded-lg text-sm font-medium text-emerald-700 bg-emerald-50">
                分類：零用金
              </div>
            </>
          )}
          <input
            type="number"
            name="amount"
            placeholder="金額"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <input
          type="date"
          name="date"
          required
          defaultValue={todayTW()}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <input
          name="description"
          placeholder="其他備註（選填）"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        {canViewAllExpenses ? (
          <div className="rounded-lg border border-orange-100 bg-orange-50/70 p-3">
            <div className="mb-2 text-sm font-semibold text-orange-800">便當餐費輔助欄（選填）</div>
            <div className="grid gap-3 md:grid-cols-2">
              <input
                name="lunchSource"
                list="lunch-source-options"
                placeholder={
                  lunchVendorNames.length > 0
                    ? `便當店家（可輸入或選 ${lunchVendorNames.join('／')}）`
                    : `便當店家（可到「廠商管理」設定常用廠商，或直接輸入 ${mealSourceLabels.vendorA}／${mealSourceLabels.vendorB}）`
                }
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <datalist id="lunch-source-options">
                {lunchVendorNames.map((name) => (
                  <option key={name} value={name} />
                ))}
                <option value={mealSourceLabels.vendorA} />
                <option value={mealSourceLabels.vendorB} />
                <option value="其他便當" />
              </datalist>
              <select
                name="lunchTarget"
                defaultValue=""
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="">對象…</option>
                <option value="elder">長者餐</option>
                <option value="caregiver">外傭餐</option>
                <option value="mixed">長者/外傭混合</option>
                <option value="special">特殊餐</option>
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.01"
                  name="lunchUnitPrice"
                  placeholder="單價"
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
                <input
                  type="number"
                  name="lunchCount"
                  placeholder="份數"
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
            </div>
            <p className="mt-2 text-xs text-orange-700">
              若長者餐與外傭餐來自不同店家或不同單價，請拆成不同筆支出；填好店家、對象、單價與份數後，系統會自動整理備註。
            </p>
          </div>
        ) : null}
        <button
          type="submit"
          className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700"
        >
          {canViewAllExpenses ? '新增支出' : '新增零用金紀錄'}
        </button>
      </form>

      <form className="mb-3 flex gap-2">
        <input
          type="month"
          name="month"
          defaultValue={month}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <button type="submit" className="px-4 py-2 bg-white border rounded-lg text-sm">
          查詢
        </button>
      </form>

      {canViewAllExpenses ? (
        <div className="bg-white rounded-xl shadow-sm p-3 mb-3">
          <div className="text-sm">
            {month} 支出合計：
            <span className="font-bold text-lg ml-2 text-emerald-700">${total.toLocaleString()}</span>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 mb-3 md:grid-cols-4">
            <div className="bg-white rounded-xl shadow-sm p-3">
              <div className="text-xs text-gray-500">上月結轉</div>
              <div className={`text-lg font-bold ${openingBalance >= 0 ? 'text-sky-600' : 'text-red-600'}`}>
                ${openingBalance.toLocaleString()}
              </div>
            </div>
            <div className="bg-white rounded-xl shadow-sm p-3">
              <div className="text-xs text-gray-500">零用金收入</div>
              <div className="text-lg font-bold text-emerald-700">${totalIncome.toLocaleString()}</div>
            </div>
            <div className="bg-white rounded-xl shadow-sm p-3">
              <div className="text-xs text-gray-500">零用金支出</div>
              <div className="text-lg font-bold text-rose-600">${totalExpense.toLocaleString()}</div>
            </div>
            <div className="bg-white rounded-xl shadow-sm p-3">
              <div className="text-xs text-gray-500">本月結餘</div>
              <div className={`text-lg font-bold ${closingBalance >= 0 ? 'text-sky-600' : 'text-red-600'}`}>
                ${closingBalance.toLocaleString()}
              </div>
            </div>
            <div className="col-span-2 rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-800 md:col-span-4">
              本月結餘會自動延續到下月：上月結轉 + 本月收入 - 本月支出 = 本月結餘。
              {currentSnapshot ? `（${snapshotStatus}）` : '（尚未建立快照）'}
            </div>
          </div>

          <div className="mb-4 rounded-xl border border-emerald-100 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-800">零用金月結快照</h2>
                <p className="mt-1 text-sm text-gray-500">
                  儲存後，下月會直接沿用這筆結餘；需要重算時再按一次更新即可。
                </p>
              </div>
              {canSaveSnapshot ? (
                <form action={saveSnapshotAction}>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    {currentSnapshot ? '更新本月結轉' : '儲存本月結轉'}
                  </button>
                </form>
              ) : null}
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="text-left text-gray-500">
                  <tr className="border-b">
                    <th className="py-2">月份</th>
                    <th className="text-right">上月結轉</th>
                    <th className="text-right">收入</th>
                    <th className="text-right">支出</th>
                    <th className="text-right">本月結餘</th>
                    <th>更新人</th>
                    <th>更新時間</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshotHistory.length === 0 ? (
                    <tr>
                      <td className="py-4 text-gray-400" colSpan={7}>
                        目前還沒有月結快照
                      </td>
                    </tr>
                  ) : (
                    snapshotHistory.map((snapshot) => (
                      <tr key={snapshot.month} className="border-b last:border-0">
                        <td className="py-2 font-medium text-gray-800">{snapshot.month}</td>
                        <td className="py-2 text-right">${Number(snapshot.openingBalance).toLocaleString()}</td>
                        <td className="py-2 text-right text-emerald-700">${Number(snapshot.incomeTotal).toLocaleString()}</td>
                        <td className="py-2 text-right text-rose-600">${Number(snapshot.expenseTotal).toLocaleString()}</td>
                        <td className="py-2 text-right font-semibold">${Number(snapshot.closingBalance).toLocaleString()}</td>
                        <td className="py-2">{snapshot.createdBy || '系統'}</td>
                        <td className="py-2 text-gray-500">{snapshot.updatedAt.toLocaleString('zh-TW')}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ── 本月用餐統計核對表 ──────────────────────────────────── */}
      {canViewAllExpenses && mealDays.length > 0 && (
        <details className="mb-4 bg-white rounded-xl shadow-sm overflow-hidden">
          <summary className="flex items-center gap-2 p-3 cursor-pointer font-semibold text-sm text-gray-700 hover:bg-gray-50">
            <UtensilsCrossed className="w-4 h-4 text-orange-500" />
            {month} 用餐統計核對表
            <span className="ml-auto text-xs font-normal text-gray-400">
              長者 {mealTotalElder} 份 ＋ 外傭 {mealTotalCaregiver} 份 ＝ 合計 {mealTotalElder + mealTotalCaregiver} 份
            </span>
          </summary>
          <div className="border-t px-3 pb-3">
            <p className="text-xs text-gray-500 mt-2 mb-2">
              💡 核對建議：本表依快速登記自動產生，可對照廠商送餐紀錄或紙本簽收單。便當店請用「便當餐費」登記支出；若有不同店家或不同單價，請拆成不同筆，並填寫來源、對象、單價與份數。若由據點人員自行採購，長者餐費收入仍依快速登記收費，支出請改用「零用金」或實際採購分類，不需再登記便當店費用。
            </p>
            <div className="overflow-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-orange-50 text-gray-600 text-xs">
                    <th className="text-left p-2 border border-gray-200">日期</th>
                    <th className="text-center p-2 border border-gray-200">長者用餐</th>
                    <th className="text-center p-2 border border-gray-200">外傭用餐</th>
                    <th className="text-center p-2 border border-gray-200 font-bold">合計</th>
                    <th className="text-left p-2 border border-gray-200 text-gray-400">核對欄（紙本）</th>
                  </tr>
                </thead>
                <tbody>
                  {mealDays.map(([date, v]) => (
                    <tr key={date} className="hover:bg-orange-50/50">
                      <td className="p-2 border border-gray-200 font-mono text-xs">{date}</td>
                      <td className="p-2 border border-gray-200 text-center">{v.elder > 0 ? `${v.elder} 份` : '—'}</td>
                      <td className="p-2 border border-gray-200 text-center">{v.caregiver > 0 ? `${v.caregiver} 份` : '—'}</td>
                      <td className="p-2 border border-gray-200 text-center font-bold text-orange-700">{v.elder + v.caregiver} 份</td>
                      <td className="p-2 border border-gray-200 text-gray-300 text-xs">_____ 份 ✓</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-orange-50 font-bold text-sm">
                    <td className="p-2 border border-gray-200">合計</td>
                    <td className="p-2 border border-gray-200 text-center text-orange-700">{mealTotalElder} 份</td>
                    <td className="p-2 border border-gray-200 text-center text-orange-700">{mealTotalCaregiver} 份</td>
                    <td className="p-2 border border-gray-200 text-center text-orange-800">{mealTotalElder + mealTotalCaregiver} 份</td>
                    <td className="p-2 border border-gray-200"></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </details>
      )}

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {records.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-400">{canViewAllExpenses ? '本月無記錄' : '本月無零用金記錄'}</p>
        ) : (
          records.map((r) => {
            const dateLabel = formatDate(r.date);
            const driverTripDetails =
              r.category === '駕駛薪資' && r.createdBy === QUICK_AUTO_CREATED_BY
                ? (driverTripsByDate.get(dateLabel) ?? [])
                : [];

            if (driverTripDetails.length === 0) {
              return (
                <div key={r.id} className="flex items-center justify-between p-3">
                  <ExpenseRecordSummary
                    category={r.category}
                    dateLabel={dateLabel}
                    type={r.type}
                    description={r.description}
                  />
                  <ExpenseRecordActions type={r.type} amount={Number(r.amount)} siteId={siteId} recordId={r.id} />
                </div>
              );
            }

            return (
              <details key={r.id} className="group">
                <div className="flex items-center justify-between gap-3 p-3">
                  <summary className="block min-w-0 flex-1 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <ExpenseRecordSummary
                      category={r.category}
                      dateLabel={dateLabel}
                      type={r.type}
                      description={r.description}
                      detailHint={`點一下查看 ${driverTripDetails.length} 趟明細`}
                      expandable
                    />
                  </summary>
                  <ExpenseRecordActions type={r.type} amount={Number(r.amount)} siteId={siteId} recordId={r.id} />
                </div>
                <DriverTripBreakdown trips={driverTripDetails} />
              </details>
            );
          })
        )}
      </div>
    </div>
  );
}

function ExpenseRecordSummary({
  category,
  dateLabel,
  type,
  description,
  detailHint,
  expandable = false,
}: {
  category: string;
  dateLabel: string;
  type: 'income' | 'expense';
  description?: string | null;
  detailHint?: string;
  expandable?: boolean;
}) {
  return (
    <div className="min-w-0 text-sm">
      <div className="flex items-center gap-2">
        {expandable ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-emerald-600 transition-transform group-open:rotate-180" />
        ) : null}
        <span className="font-medium">{category}</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            type === 'income' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
          }`}
        >
          {type === 'income' ? '收入' : '支出'}
        </span>
        <span className="text-xs text-gray-500">{dateLabel}</span>
      </div>
      {description ? (
        <div className="mt-0.5 text-xs text-gray-500">{stripQuickSystemMarkers(description)}</div>
      ) : null}
      {detailHint ? <div className="mt-1 text-xs font-medium text-emerald-600">{detailHint}</div> : null}
    </div>
  );
}

function ExpenseRecordActions({
  type,
  amount,
  siteId,
  recordId,
}: {
  type: 'income' | 'expense';
  amount: number;
  siteId: string;
  recordId: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className={`font-semibold ${type === 'income' ? 'text-emerald-700' : 'text-rose-600'}`}>
        {type === 'income' ? '+' : '-'}${amount.toLocaleString()}
      </span>
      <form
        action={async () => {
          'use server';
          await deleteFinance(siteId, recordId);
        }}
      >
        <button type="submit" className="p-1 text-red-500 hover:text-red-700">
          <Trash2 className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

function DriverTripBreakdown({
  trips,
}: {
  trips: Array<{
    id: string;
    elderName: string | null;
    direction: string;
    fee: number;
    isCaregiver: boolean;
  }>;
}) {
  const caregiverTrips = trips.filter((trip) => trip.isCaregiver).length;
  const elderTrips = trips.length - caregiverTrips;
  const totalFee = trips.reduce((sum, trip) => sum + trip.fee, 0);

  return (
    <div className="border-t border-emerald-100 bg-emerald-50/40 px-3 pb-3">
      <div className="pt-3 text-xs text-emerald-700">
        共 {trips.length} 趟，長者 {elderTrips} 趟、外傭 {caregiverTrips} 趟，合計 ${totalFee.toLocaleString()}
      </div>
      <div className="mt-2 space-y-2">
        {trips.map((trip) => (
          <div
            key={trip.id}
            className="flex items-center justify-between rounded-lg border border-emerald-100 bg-white px-3 py-2"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-800">
                <span className="font-medium">{trip.elderName || '未指定長者'}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    trip.isCaregiver ? 'bg-purple-100 text-purple-700' : 'bg-sky-100 text-sky-700'
                  }`}
                >
                  {trip.isCaregiver ? '外傭' : '長者'}
                </span>
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  {trip.direction === 'pickup' ? '去程' : '回程'}
                </span>
              </div>
            </div>
            <span className="text-sm font-semibold text-emerald-700">${trip.fee.toLocaleString()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
