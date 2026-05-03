import Link from 'next/link';
import { ArrowLeft, Wallet, Trash2, UtensilsCrossed } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getMonthRange, todayTW } from '@/lib/utils';
import { createFinance, deleteFinance } from './actions';
import { QUICK_AUTO_CREATED_BY } from '@/lib/quick-registration';

const EXPENSE_CATEGORIES = [
  '薪資',
  '房租',
  '水電',
  '材料',
  '便當',
  '交通',
  '清潔',
  '維修',
  '雜支',
];

export default async function ExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { site: siteId } = await params;
  const sp = await searchParams;
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sp.month || defaultMonth;
  const { start, end } = getMonthRange(month);

  const records = await prisma.financeRecord.findMany({
    where: { siteId, type: 'expense', date: { gte: start, lt: end } },
    orderBy: { date: 'desc' },
  });

  // 本月用餐統計：查詢快速登記自動產生的餐費收入記錄
  const mealRecords = await prisma.financeRecord.findMany({
    where: {
      siteId,
      createdBy: QUICK_AUTO_CREATED_BY,
      category: { in: ['餐費收入', '外傭餐費收入'] },
      date: { gte: start, lt: end },
    },
    select: { date: true, category: true },
    orderBy: { date: 'asc' },
  });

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

  const total = records.reduce((sum, r) => sum + Number(r.amount), 0);

  async function addAction(formData: FormData) {
    'use server';
    await createFinance(siteId, formData);
  }

  return (
    <div className="max-w-3xl mx-auto p-4">
      <Link
        href={`/${siteId}`}
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
      >
        <ArrowLeft className="w-4 h-4" />
        返回
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <Wallet className="w-5 h-5 text-emerald-600" />
        支出登記
      </h1>

      <form action={addAction} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <input type="hidden" name="type" value="expense" />
        <div className="grid grid-cols-2 gap-3">
          <select
            name="category"
            required
            defaultValue=""
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="" disabled>
              分類…
            </option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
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
          placeholder="備註（選填）"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <button
          type="submit"
          className="w-full py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700"
        >
          新增支出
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

      <div className="bg-white rounded-xl shadow-sm p-3 mb-3">
        <div className="text-sm">
          {month} 支出合計：
          <span className="font-bold text-lg ml-2 text-emerald-700">
            ${total.toLocaleString()}
          </span>
        </div>
      </div>

      {/* ── 本月用餐統計核對表 ──────────────────────────────────── */}
      {mealDays.length > 0 && (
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
              💡 核對建議：本表依快速登記自動產生，可對照廠商送餐紀錄或紙本簽收單。若有兩家廠商，可在支出登記備註欄分別填入廠商名稱（如「廠商A便當 20份」「廠商B便當 8份」）方便對帳。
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
          <p className="p-8 text-center text-sm text-gray-400">本月無記錄</p>
        ) : (
          records.map((r) => (
            <div key={r.id} className="flex items-center justify-between p-3">
              <div className="text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{r.category}</span>
                  <span className="text-xs text-gray-500">
                    {r.date.toISOString().split('T')[0]}
                  </span>
                </div>
                {r.description && (
                  <div className="text-xs text-gray-500 mt-0.5">{r.description}</div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="font-semibold text-emerald-700">
                  ${Number(r.amount).toLocaleString()}
                </span>
                <form
                  action={async () => {
                    'use server';
                    await deleteFinance(siteId, r.id);
                  }}
                >
                  <button type="submit" className="text-red-500 hover:text-red-700 p-1">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
