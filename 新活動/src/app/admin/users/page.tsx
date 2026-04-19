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
        className="inline-flex items-center gap-1 text-gray-600 text-sm mb-4 hover:text-gray-800"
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
          <input
            name="id"
            placeholder="帳號 ID"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            name="name"
            placeholder="姓名"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <input
            type="password"
            name="password"
            placeholder="密碼"
            required
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <select
            name="role"
            defaultValue="staff"
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="superAdmin">總管理員</option>
            <option value="financeAdmin">財務管理員</option>
            <option value="siteAdmin">據點管理員</option>
            <option value="staff">一般員工</option>
          </select>
          <select
            name="siteId"
            required
            defaultValue=""
            className="col-span-2 px-3 py-2 border border-gray-300 rounded-lg text-sm"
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
                  className="text-xs px-2 py-1 border rounded text-gray-600"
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
                placeholder="重設密碼"
                className="flex-1 px-2 py-1 border border-gray-200 rounded text-xs"
              />
              <button
                type="submit"
                className="text-xs px-2 py-1 bg-amber-100 text-amber-700 rounded"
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
