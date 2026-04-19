'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, Home, ArrowLeft } from 'lucide-react';

export function SiteNav({
  siteId,
  siteName,
  siteColor,
  userName,
}: {
  siteId: string;
  siteName: string;
  siteColor?: string;
  userName: string;
}) {
  const router = useRouter();

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
    router.refresh();
  }

  return (
    <header
      className="sticky top-0 z-40 bg-white shadow-sm border-b border-gray-100"
      style={{ borderTopColor: siteColor, borderTopWidth: 3 }}
    >
      <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="p-2 rounded-lg hover:bg-gray-100 transition" title="切換據點">
            <ArrowLeft className="w-4 h-4 text-gray-600" />
          </Link>
          <div>
            <h1 className="font-bold text-gray-800 text-sm sm:text-base">{siteName}</h1>
            <p className="text-xs text-gray-500">{userName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/${siteId}`}
            className="p-2 rounded-lg hover:bg-gray-100 transition"
            title="據點首頁"
          >
            <Home className="w-4 h-4 text-gray-600" />
          </Link>
          <button
            onClick={handleLogout}
            className="p-2 rounded-lg hover:bg-gray-100 transition"
            title="登出"
          >
            <LogOut className="w-4 h-4 text-gray-600" />
          </button>
        </div>
      </div>
    </header>
  );
}
