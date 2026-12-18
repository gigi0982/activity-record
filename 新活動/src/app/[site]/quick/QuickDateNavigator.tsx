'use client';

import { useRouter } from 'next/navigation';

export function QuickDateNavigator({ siteId, selectedDate }: { siteId: string; selectedDate: string }) {
  const router = useRouter();

  function navigateToDate(date: string) {
    if (!date) return;
    router.push(`/${siteId}/quick?date=${encodeURIComponent(date)}`);
  }

  return (
    <input
      type="date"
      name="date"
      value={selectedDate}
      onChange={(event) => navigateToDate(event.currentTarget.value)}
      required
      className="w-full rounded-xl border border-gray-300 px-4 py-3 text-lg font-semibold"
    />
  );
}
