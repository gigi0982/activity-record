'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

export function HealthTimeControls({
  siteId,
  selectedDate,
  selectedSlot,
  historyElderId,
}: {
  siteId: string;
  selectedDate: string;
  selectedSlot: '上午' | '下午';
  historyElderId?: string;
}) {
  const [date, setDate] = useState(selectedDate);
  const [slot, setSlot] = useState<'上午' | '下午'>(selectedSlot);
  const oppositeSlot = slot === '上午' ? '下午' : '上午';
  const oppositeHref = useMemo(
    () =>
      `/${siteId}/health?date=${encodeURIComponent(date)}&slot=${encodeURIComponent(oppositeSlot)}${
        historyElderId ? `&historyElder=${encodeURIComponent(historyElderId)}` : ''
      }`,
    [date, historyElderId, oppositeSlot, siteId]
  );

  return (
    <div className="mb-4 grid gap-3 rounded-xl bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto]">
      <form id="health-time-controls" className="contents">
        {historyElderId ? <input type="hidden" name="historyElder" value={historyElderId} /> : null}
        <div>
          <label htmlFor="date" className="mb-1 block text-xs font-medium text-gray-500">
            量測日期
          </label>
          <input
            id="date"
            type="date"
            name="date"
            value={date}
            onChange={(event) => setDate(event.currentTarget.value)}
            className="min-h-11 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="slot" className="mb-1 block text-xs font-medium text-gray-500">
            量測時段
          </label>
          <select
            id="slot"
            name="slot"
            value={slot}
            onChange={(event) => setSlot(event.currentTarget.value === '下午' ? '下午' : '上午')}
            className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            <option value="上午">上午</option>
            <option value="下午">下午</option>
          </select>
        </div>
        <button
          type="submit"
          className="min-h-11 rounded-lg border bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-rose-500/30 lg:mt-5"
        >
          套用日期 / 時段
        </button>
      </form>
      <Link
        href={oppositeHref}
        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-rose-500 px-4 py-2 text-sm font-bold text-white hover:bg-rose-600 focus-visible:ring-2 focus-visible:ring-rose-500/40 lg:mt-5"
      >
        直接切到{oppositeSlot}
      </Link>
    </div>
  );
}
