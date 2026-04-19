import Link from 'next/link';
import { ArrowLeft, FileBarChart } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getMonthRange } from '@/lib/utils';
import { createFinance } from '../expense/actions';

const INCOME_CATEGORIES = ['長照補助', '社會局', '自籌款', '家屬繳費', '其他收入'];

export default async function FeesPage({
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
    where: { siteId, date: { gte: start, lt: end } },
    orderBy: { date: 'desc' },
  });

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

  async function addIncomeAction(formData: FormData) {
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
        <FileBarChart className="w-5 h-5 text-indigo-600" />
        月結報表
      </h1>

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
            required
            defaultValue=""
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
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
            placeholder="金額"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
        </div>
        <input
          type="date"
          name="date"
          required
          defaultValue={`${month}-01`}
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
          新增收入
        </button>
      </form>

      <div className="grid grid-cols-2 gap-3">
        <CategoryTable title="收入明細" items={incomeByCat} color="emerald" />
        <CategoryTable title="支出明細" items={expenseByCat} color="rose" />
      </div>
    </div>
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
      <h3 className="text-sm font-semibold text-gray-700 mb-2">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-xs text-gray-400">—</p>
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
