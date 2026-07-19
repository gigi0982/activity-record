import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, DollarSign, Inbox } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { getMonthRange } from '@/lib/utils';

export default async function AdminFinancePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const me = await getCurrentUser();
  if (!me || (me.role !== 'superAdmin' && me.role !== 'financeAdmin')) notFound();

  const sp = await searchParams;
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = sp.month || defaultMonth;
  const { start, end } = getMonthRange(month);

  const sites = await prisma.site.findMany({ orderBy: { name: 'asc' } });
  const records = await prisma.financeRecord.findMany({
    where: { date: { gte: start, lt: end } },
  });

  const bySite: Record<string, { income: number; expense: number }> = {};
  for (const s of sites) bySite[s.id] = { income: 0, expense: 0 };
  for (const r of records) {
    if (!bySite[r.siteId]) bySite[r.siteId] = { income: 0, expense: 0 };
    if (r.type === 'income') bySite[r.siteId].income += Number(r.amount);
    else bySite[r.siteId].expense += Number(r.amount);
  }

  const totalIncome = records
    .filter((r) => r.type === 'income')
    .reduce((s, r) => s + Number(r.amount), 0);
  const totalExpense = records
    .filter((r) => r.type === 'expense')
    .reduce((s, r) => s + Number(r.amount), 0);

  return (
    <div className="max-w-4xl mx-auto p-4">
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-700 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft className="w-4 h-4" />
        返回首頁
      </Link>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <DollarSign className="w-5 h-5 text-emerald-600" />
          跨據點財務總覽
        </h1>
        <Link
          href="/admin/line-receipts"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-500/30"
        >
          <Inbox className="h-4 w-4" />
          LINE 發票草稿
        </Link>
      </div>

      <form className="mb-3 flex gap-2">
        <input
          type="month"
          name="month"
          aria-label="查詢月份"
          defaultValue={month}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
        />
        <button
          type="submit"
          className="rounded-lg border bg-white px-4 py-2 text-sm hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30"
        >
          查詢
        </button>
      </form>

      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-xs text-gray-500">總收入</div>
          <div className="text-xl font-bold text-emerald-700">
            ${totalIncome.toLocaleString()}
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-xs text-gray-500">總支出</div>
          <div className="text-xl font-bold text-rose-600">${totalExpense.toLocaleString()}</div>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-4">
          <div className="text-xs text-gray-500">總結餘</div>
          <div className="text-xl font-bold text-sky-600">
            ${(totalIncome - totalExpense).toLocaleString()}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="text-left py-2">據點</th>
              <th className="text-right py-2">收入</th>
              <th className="text-right py-2">支出</th>
              <th className="text-right py-2">結餘</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => {
              const v = bySite[s.id] || { income: 0, expense: 0 };
              const balance = v.income - v.expense;
              return (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="py-2">{s.name}</td>
                  <td className="text-right text-emerald-700">
                    ${v.income.toLocaleString()}
                  </td>
                  <td className="text-right text-rose-600">${v.expense.toLocaleString()}</td>
                  <td
                    className={`text-right font-semibold ${
                      balance >= 0 ? 'text-sky-600' : 'text-red-600'
                    }`}
                  >
                    ${balance.toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
