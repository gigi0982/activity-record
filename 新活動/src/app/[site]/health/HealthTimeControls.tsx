'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

export function HealthTimeControls({
  siteId,
  selectedDate,
  selectedSlot,
}: {
  siteId: string;
  selectedDate: string;
  selectedSlot: '上午' | '下午';
}) {
  const [date, setDate] = useState(selectedDate);
  const [slot, setSlot] = useState<'上午' | '下午'>(selectedSlot);
  const oppositeSlot = slot === '上午' ? '下午' : '上午';
  const oppositeHref = useMemo(
    () => `/${siteId}/health?date=${encodeURIComponent(date)}&slot=${encodeURIComponent(oppositeSlot)}`,
    [date, oppositeSlot, siteId]
  );

  return (
    <div className="mb-4 grid gap-3 rounded-xl bg-white p-4 shadow-sm md:grid-cols-[1fr_1fr_auto_auto]">
      <form id="health-time-controls" className="contents">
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
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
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
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            <option value="上午">上午</option>
            <option value="下午">下午</option>
          </select>
        </div>
        <button
          type="submit"
          className="mt-5 rounded-lg border bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50"
        >
          套用日期 / 時段
        </button>
      </form>
      <Link
        href={oppositeHref}
        className="mt-5 inline-flex items-center justify-center rounded-lg bg-rose-500 px-4 py-2 text-sm font-bold text-white hover:bg-rose-600"
      >
        直接切到{oppositeSlot}
      </Link>
    </div>
  );
}
