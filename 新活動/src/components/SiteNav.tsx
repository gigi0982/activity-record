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
      className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/90"
      style={{ borderTopColor: siteColor, borderTopWidth: 3 }}
    >
      <div className="safe-area-x mx-auto flex max-w-6xl items-center justify-between py-2.5 sm:py-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link
            href="/"
            aria-label="切換據點"
            className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-sky-500/40"
            title="切換據點"
          >
            <ArrowLeft aria-hidden="true" className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-bold text-gray-800 text-sm sm:text-base">{siteName}</h1>
            <p className="truncate text-xs text-gray-600">{userName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/${siteId}`}
            aria-label="前往據點首頁"
            className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-sky-500/40"
            title="據點首頁"
          >
            <Home aria-hidden="true" className="w-4 h-4" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="登出"
            className="rounded-lg p-2 text-gray-700 hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-sky-500/40"
            title="登出"
          >
            <LogOut aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
