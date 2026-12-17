'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { createClientRecordId } from '@/lib/client-id';
import { WELFARE_STATUS_OPTIONS, type WelfareStatusChange } from '@/lib/transport-billing';

type Row = { id: string; status: string; effectiveFrom: string; note: string };

function toRow(change: WelfareStatusChange): Row {
  return { id: change.id, status: change.status, effectiveFrom: change.effectiveFrom, note: change.note };
}

/**
 * 身份別切換紀錄：每筆記著「從哪一天起算身份別變成什麼」，交通車 BD03 自付額會依每趟實際日期
 * 套用對應那一筆，而不是只看現在畫面上這個欄位的值。沒有任何紀錄時，行為和以前完全一樣（只看上面那個下拉選單）。
 */
export function WelfareStatusHistoryFields({ history }: { history: WelfareStatusChange[] }) {
  const [rows, setRows] = useState<Row[]>(() => history.map(toRow));

  return (
    <div className="rounded-lg border border-gray-200 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-700">身份別切換紀錄（選填）</p>
        <button
          type="button"
          onClick={() => setRows((current) => [...current, { id: createClientRecordId(), status: '', effectiveFrom: '', note: '' }])}
          className="inline-flex items-center gap-1 text-sm text-emerald-700 hover:text-emerald-800"
        >
          <Plus className="h-4 w-4" /> 新增一筆
        </button>
      </div>
      <p className="text-xs text-gray-500">
        有填的話，交通車自付額會依每天實際適用的身份別分別計算；沒有紀錄涵蓋到的日期，一律用上面「身份別」欄位的值。
      </p>
      {rows.length === 0 && <p className="text-sm text-gray-400">目前沒有切換紀錄。</p>}
      {rows.map((row, index) => (
        <div key={row.id} className="grid grid-cols-12 gap-2 items-start">
          <input type="hidden" name="welfareHistoryId" value={row.id} />
          <select
            name="welfareHistoryStatus"
            value={row.status}
            onChange={(e) => setRows((current) => current.map((r, i) => (i === index ? { ...r, status: e.target.value } : r)))}
            className="col-span-4 px-2 py-1.5 border border-gray-300 rounded-lg text-sm"
          >
            <option value="">身份別</option>
            {WELFARE_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            type="date"
            name="welfareHistoryEffectiveFrom"
            value={row.effectiveFrom}
            onChange={(e) => setRows((current) => current.map((r, i) => (i === index ? { ...r, effectiveFrom: e.target.value } : r)))}
            className="col-span-3 px-2 py-1.5 border border-gray-300 rounded-lg text-sm"
          />
          <input
            type="text"
            name="welfareHistoryNote"
            placeholder="備註（例如公文字號）"
            value={row.note}
            onChange={(e) => setRows((current) => current.map((r, i) => (i === index ? { ...r, note: e.target.value } : r)))}
            className="col-span-4 px-2 py-1.5 border border-gray-300 rounded-lg text-sm"
          />
          <button
            type="button"
            onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
            className="col-span-1 flex justify-center items-center text-gray-400 hover:text-red-600"
            aria-label="刪除這筆"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
