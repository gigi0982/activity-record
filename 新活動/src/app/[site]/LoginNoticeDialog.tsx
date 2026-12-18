'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import type { SiteNoticePopupItem } from '@/lib/site-notices';
import { ReminderActions } from './ReminderActions';

const SESSION_STORAGE_KEY = 'show-post-login-notices';

export function LoginNoticeDialog({ siteId, items }: { siteId: string; items: SiteNoticePopupItem[] }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (items.length === 0) return;
    if (window.sessionStorage.getItem(SESSION_STORAGE_KEY) !== '1') return;
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);

    const frameId = window.requestAnimationFrame(() => {
      setOpen(true);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [items.length]);

  if (!open || items.length === 0) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-notice-title"
        className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-amber-100 p-2 text-amber-700">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h2 id="login-notice-title" className="text-lg font-semibold text-gray-900">登入提醒</h2>
              <p className="mt-1 text-sm text-gray-500">這次登入需要留意的公告、診斷書、關懷訪視與定期評估提醒。</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700"
            aria-label="關閉提醒"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-3 overflow-y-auto px-5 py-4">
          {items.map((item) => (
            <div
              key={item.id}
              className={`overflow-hidden rounded-xl border transition hover:shadow-sm ${
                item.tone === 'red'
                  ? 'border-red-200 bg-red-50'
                  : item.tone === 'amber'
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-slate-200 bg-slate-50'
              }`}
            >
              <Link href={item.href} onClick={() => setOpen(false)} className="block px-4 py-3">
                <div className="flex items-center gap-2 text-xs font-medium">
                  <span
                    className={`rounded-full px-2 py-0.5 ${
                      item.kind === 'assessmentAlert' || item.kind === 'assessmentFrequency'
                        ? 'bg-red-100 text-red-700'
                        : item.kind === 'certificate' || item.kind === 'careVisit'
                        ? item.tone === 'red'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                  >
                    {item.kind === 'assessmentAlert'
                    ? '評估等級警示'
                    : item.kind === 'assessmentFrequency'
                      ? '定期評估提醒'
                    : item.kind === 'certificate'
                    ? '診斷書提醒'
                    : item.kind === 'careVisit'
                      ? '關懷訪視提醒'
                        : '公告'}
                  </span>
                  <span className="text-gray-500">{item.meta}</span>
                </div>
                <div className="mt-2 text-sm font-semibold text-gray-900">{item.title}</div>
                {item.content ? <p className="mt-1 text-sm text-gray-600">{item.content}</p> : null}
              </Link>
              <ReminderActions siteId={siteId} reminderKey={item.reminderKey} />
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-gray-100 px-5 py-4">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-11 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
          >
            關閉視窗
          </button>
        </div>
      </div>
    </div>
  );
}
