import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getAllSites } from '@/config/sites';
import { getCurrentUser } from '@/lib/session';
import { LogOut, Building2 } from 'lucide-react';

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  if (user.role === 'siteAdmin' || user.role === 'staff') {
    redirect(`/${user.siteId}`);
  }

  const sites = getAllSites();

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 to-indigo-100 p-4 sm:p-8">
      <div className="max-w-4xl mx-auto">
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
          <div className="mt-8 text-center">
            <Link
              href="/admin/users"
              className="inline-block px-6 py-3 bg-gray-800 text-white rounded-lg text-sm hover:bg-gray-700 transition"
            >
              系統管理後台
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
