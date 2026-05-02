import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/session';
import { createUser, resetPassword, toggleUserActive } from './actions';

export default async function AdminUsersPage() {
  const me = await getCurrentUser();
  if (!me || me.role !== 'superAdmin') notFound();

  const [users, sites] = await Promise.all([
    prisma.user.findMany({
      include: { site: { select: { name: true } } },
      orderBy: [{ isActive: 'desc' }, { role: 'asc' }, { name: 'asc' }],
    }),
    prisma.site.findMany({ orderBy: { name: 'asc' } }),
  ]);

  return (
    <div className="max-w-4xl mx-auto p-4">
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1 text-sm text-gray-700 hover:text-gray-900 focus-visible:ring-2 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft className="w-4 h-4" />
        返回首頁
      </Link>

      <h1 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-red-600" />
        使用者管理
      </h1>

      <form action={createUser} className="bg-white rounded-xl shadow-sm p-4 mb-4 space-y-3">
        <h2 className="text-sm font-semibold text-gray-700">新增帳號</h2>
        <div className="grid grid-cols-2 gap-3">
          <label htmlFor="new-user-id" className="sr-only">
            帳號 ID
          </label>
          <input
            id="new-user-id"
            name="id"
            aria-label="帳號 ID"
            autoCapitalize="none"
            autoComplete="username"
            spellCheck={false}
            placeholder="帳號 ID…"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <label htmlFor="new-user-name" className="sr-only">
            姓名
          </label>
          <input
            id="new-user-name"
            name="name"
            aria-label="姓名"
            autoComplete="name"
            placeholder="姓名…"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <label htmlFor="new-user-password" className="sr-only">
            密碼
          </label>
          <input
            id="new-user-password"
            type="password"
            name="password"
            aria-label="密碼"
            autoComplete="new-password"
            placeholder="密碼…"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <label htmlFor="new-user-role" className="sr-only">
            使用者角色
          </label>
          <select
            id="new-user-role"
            name="role"
            aria-label="使用者角色"
            defaultValue="staff"
            className="bg-white px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="superAdmin">總管理員</option>
            <option value="financeAdmin">財務管理員</option>
            <option value="siteAdmin">據點管理員</option>
            <option value="staff">一般員工</option>
          </select>
          <label htmlFor="new-user-site" className="sr-only">
            所屬據點
          </label>
          <select
            id="new-user-site"
            name="siteId"
            aria-label="所屬據點"
            required
            defaultValue=""
            className="col-span-2 bg-white px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="" disabled>
              選擇據點…
            </option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="w-full py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
        >
          建立帳號
        </button>
      </form>

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {users.map((u) => (
          <div key={u.id} className="p-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium">
                  {u.name}
                  <span className="text-xs text-gray-500 ml-2">({u.id})</span>
                  {!u.isActive && (
                    <span className="ml-2 text-xs bg-gray-200 rounded px-1.5">停用</span>
                  )}
                </div>
                <div className="text-xs text-gray-500">
                  {u.role} · {u.site.name}
                </div>
              </div>
              <form
                action={async () => {
                  'use server';
                  await toggleUserActive(u.id);
                }}
              >
                <button
                  type="submit"
                  aria-label={`${u.isActive ? '停用' : '啟用'} ${u.name}`}
                  className="rounded border px-2 py-1 text-xs text-gray-700 hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-sky-500/30"
                >
                  {u.isActive ? '停用' : '啟用'}
                </button>
              </form>
            </div>
            <form
              action={async (fd: FormData) => {
                'use server';
                await resetPassword(u.id, fd);
              }}
              className="flex gap-2 mt-2"
            >
              <input
                type="password"
                name="password"
                aria-label={`${u.name} 的新密碼`}
                autoComplete="new-password"
                placeholder="重設密碼…"
                className="flex-1 px-2 py-1 border border-gray-200 rounded text-xs"
              />
              <button
                type="submit"
                aria-label={`重設 ${u.name} 的密碼`}
                className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-800 hover:bg-amber-200 focus-visible:ring-2 focus-visible:ring-amber-400/40"
              >
                重設
              </button>
            </form>
          </div>
        ))}
      </div>
    </div>
  );
}
