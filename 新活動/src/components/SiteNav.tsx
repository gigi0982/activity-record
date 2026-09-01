'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, Building2, Home, Loader2, LogOut } from 'lucide-react';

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
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  async function handleLogout() {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    setLogoutError('');
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error('Logout failed');
      router.replace('/login?loggedOut=1');
      router.refresh();
    } catch {
      setLogoutError('登出失敗，請再試一次。');
      setIsLoggingOut(false);
    }
  }

  return (
    <header
      className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/90"
      style={{ borderTopColor: siteColor, borderTopWidth: 3 }}
    >
      <div className="safe-area-x mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <Link
            href="/"
            aria-label="切換據點"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:border-gray-300 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
            title="切換據點"
          >
            <ArrowLeft aria-hidden="true" className="h-5 w-5" />
            <span className="hidden md:inline">切換據點</span>
          </Link>
          <div className="hidden h-8 w-px bg-gray-200 sm:block" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm sm:flex"
              style={{ backgroundColor: siteColor || '#0284c7' }}
              aria-hidden="true"
            >
              <Building2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-gray-900 sm:text-base">{siteName}</h1>
              <p className="truncate text-xs text-gray-500">登入帳號：{userName}</p>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="主要操作">
          <Link
            href={`/${siteId}`}
            aria-label="前往據點首頁"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
            title="據點首頁"
          >
            <Home aria-hidden="true" className="h-5 w-5" />
            <span className="hidden md:inline">首頁</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="登出"
            disabled={isLoggingOut}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/30 disabled:cursor-wait disabled:opacity-70"
            title="登出"
          >
            {isLoggingOut ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> : <LogOut aria-hidden="true" className="h-5 w-5" />}
            <span className="hidden md:inline">{isLoggingOut ? '登出中…' : '登出'}</span>
          </button>
          </nav>
          {logoutError ? <p role="alert" className="text-xs font-medium text-red-600">{logoutError}</p> : null}
        </div>
      </div>
    </header>
  );
}
