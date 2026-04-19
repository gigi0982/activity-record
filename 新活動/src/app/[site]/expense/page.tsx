import Link from 'next/link';
import { ArrowLeft, Wallet, Trash2 } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getMonthRange, todayTW } from '@/lib/utils';
import { createFinance, deleteFinance } from './actions';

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
