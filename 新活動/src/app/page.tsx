import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAllSites } from '@/config/sites';
import { getCurrentUser } from '@/lib/session';
import { todayTW } from '@/lib/utils';
import { createQuickAccounting } from './[site]/expense/actions';
import { LogOut, Building2, ReceiptText, Wallet, ShieldAlert } from 'lucide-react';

const EXPENSE_CATEGORIES = ['薪資', '交通薪水', '房租', '水電', '材料', '便當餐費', '便當', '交通', '清潔', '維修', '零用金', '雜支'];
const INCOME_CATEGORIES = ['補助款', '交通補助款', '家屬自付款項'];

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ accounting?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  if (user.role === 'siteAdmin' || user.role === 'staff') {
    redirect(`/${user.siteId}`);
  }

  const sites = getAllSites();
  const sp = await searchParams;
  const accountingSaved = sp.accounting === 'saved';

  async function addQuickAccountingAction(formData: FormData) {
    'use server';
    await createQuickAccounting(formData);
    redirect('/?accounting=saved');
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 to-indigo-100 p-4 sm:p-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-800">選擇據點</h1>
            <p className="text-sm text-gray-500 mt-1">
              歡迎，{user.name}（{roleLabel(user.role)}）
            </p>
          </div>
          <form action="/api/auth/logout" method="POST">
            <button
              type="submit"
              className="flex items-center gap-2 px-4 py-2 bg-white rounded-lg text-gray-600 hover:bg-gray-100 transition shadow-sm"
            >
              <LogOut className="w-4 h-4" />
              <span className="text-sm">登出</span>
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {sites.map((site) => (
            <Link
              key={site.id}
              href={`/${site.id}`}
              className="group bg-white rounded-xl p-6 shadow-sm hover:shadow-lg transition-all duration-200 border border-gray-100"
            >
              <div className="flex items-center gap-4">
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center"
                  style={{ background: `${site.color}20` }}
                >
                  <Building2 className="w-6 h-6" style={{ color: site.color }} />
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-gray-800 group-hover:text-sky-600 transition">
                    {site.name}
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">{site.shortName}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>

        {user.role === 'superAdmin' && (
          <section className="mt-8 rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <ReceiptText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-gray-800">快速記帳</h2>
                <p className="mt-1 text-sm text-gray-500">
                  支出可勾選多個據點自動均分；收入請選擇單一據點，分類固定為補助款或家屬自付款項。
                </p>
              </div>
            </div>

            {accountingSaved ? (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                已新增記帳紀錄；若為多據點支出，已依勾選據點均分建立各據點紀錄。
              </div>
            ) : null}

            <form action={addQuickAccountingAction} className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">類型</span>
                <select
                  name="type"
                  defaultValue="expense"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-800 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="expense">支出（可多據點均分）</option>
                  <option value="income">收入（單一據點）</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">金額</span>
                <input
                  type="number"
                  name="amount"
                  min="1"
                  step="0.01"
                  required
                  placeholder="例如 1200"
                  className="w-full rounded-xl border border-gray-200 px-3 py-3 text-base text-gray-800 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="block xl:col-span-2">
                <span className="mb-1 block text-sm font-medium text-gray-700">日期</span>
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={todayTW()}
                  className="w-full rounded-xl border border-gray-200 px-3 py-3 text-base text-gray-800 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="block md:col-span-2 xl:col-span-2">
                <span className="mb-1 block text-sm font-medium text-gray-700">收入／單一支出據點</span>
                <select
                  name="siteId"
                  defaultValue=""
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-800 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="" disabled>
                    選擇單一據點…
                  </option>
                  {sites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-gray-500">收入或只登記一個據點支出時可用；多據點支出請勾下方均分據點。</span>
              </label>

              <fieldset className="md:col-span-2 xl:col-span-6 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
                <legend className="px-1 text-sm font-semibold text-emerald-900">支出均分據點</legend>
                <p className="mb-3 text-xs text-emerald-800">
                  支出時可先用上方選單選單一據點，或勾選四個據點／任意幾個據點，系統會把總金額平均分攤成各據點一筆支出。
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {sites.map((site) => (
                    <label
                      key={site.id}
                      className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-white px-3 py-3 text-sm font-medium text-gray-700"
                    >
                      <input
                        type="checkbox"
                        name="siteIds"
                        value={site.id}
                        className="h-5 w-5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-400"
                      />
                      <span>{site.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="block md:col-span-1 xl:col-span-3">
                <span className="mb-1 block text-sm font-medium text-gray-700">分類</span>
                <select
                  name="category"
                  defaultValue="便當"
                  className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-800 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  {EXPENSE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                  {INCOME_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      收入：{category}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-gray-500">
                  類型選收入時請選「收入：補助款」「收入：交通補助款」或「收入：家屬自付款項」。
                </span>
              </label>

              <label className="block md:col-span-1 xl:col-span-2">
                <span className="mb-1 block text-sm font-medium text-gray-700">備註</span>
                <input
                  name="description"
                  placeholder="選填，例如 廠商A便當 20 份；自行採購請填零用金用途"
                  className="w-full rounded-xl border border-gray-200 px-3 py-3 text-base text-gray-800 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <div className="flex items-end xl:col-span-1">
                <button
                  type="submit"
                  className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-300"
                >
                  新增記帳
                </button>
              </div>
            </form>
          </section>
        )}

        {user.role === 'superAdmin' && (
          <div className="mt-8 flex flex-wrap justify-center gap-3 text-center">
            <Link
              href="/admin/bd03"
              className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-6 py-3 text-sm text-white transition hover:bg-sky-800"
            >
              <Wallet className="h-4 w-4" />
              跨據點 BD03 額度
            </Link>
            <Link
              href="/admin/finance"
              className="inline-block rounded-lg bg-emerald-700 px-6 py-3 text-sm text-white transition hover:bg-emerald-800"
            >
              跨據點財務總覽
            </Link>
            <Link
              href="/admin/users"
              className="inline-block rounded-lg bg-gray-800 px-6 py-3 text-sm text-white transition hover:bg-gray-700"
            >
              系統管理後台
            </Link>
            <Link
              href="/admin/audit"
              className="inline-flex items-center gap-2 rounded-lg bg-rose-700 px-6 py-3 text-sm text-white transition hover:bg-rose-800"
            >
              <ShieldAlert className="h-4 w-4" />
              稽核紀錄
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

function roleLabel(role: string) {
  switch (role) {
    case 'superAdmin':
      return '超級管理員';
    case 'financeAdmin':
      return '財務管理員';
    case 'siteAdmin':
      return '據點管理員';
    case 'staff':
      return '工作人員';
    default:
      return role;
  }
}
