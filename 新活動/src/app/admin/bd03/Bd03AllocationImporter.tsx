'use client';

import { useActionState, useState } from 'react';
import { ClipboardPaste, ExternalLink, TriangleAlert, CheckCircle2 } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';
import { BD03_UNMATCHED_REASON_LABELS, CSMS_QP110_URL } from '@/lib/bd03-allocation';
import { confirmBd03Import, previewBd03Import } from './import-actions';
import { initialBd03ImportActionState } from './import-state';

// 在已登入的 LCMS 頁面執行，抓 filterQp110 回傳並複製到剪貼簿。
// CSMS 需登入且擋跨域，無法由本系統直接查詢，只能請使用者在該站台內取得資料後貼回。
const BOOKMARKLET = `javascript:(async()=>{try{const n=prompt('要查詢的案主姓名（留空代表沿用目前查詢條件）','');const u=new URL('/lcms/qp/filterQp110',location.origin);if(n)u.searchParams.set('name',n);const r=await fetch(u,{credentials:'include',headers:{'X-Requested-With':'XMLHttpRequest'}});const t=await r.text();await navigator.clipboard.writeText(t);let c=0;try{const j=JSON.parse(t);c=(j.rows||j.data||j.list||[]).length}catch(e){}alert('已複製 '+c+' 筆額度分配資料，請回系統貼上。')}catch(e){alert('抓取失敗：'+e.message+'\\n請確認已登入 LCMS 並停留在額度分配頁面。')}})();`;

export function Bd03AllocationImporter() {
  const [previewState, previewAction] = useActionState(previewBd03Import, initialBd03ImportActionState);
  const [confirmState, confirmAction] = useActionState(confirmBd03Import, initialBd03ImportActionState);
  const [jsonText, setJsonText] = useState('');

  // 確認匯入後以確認結果為準，否則顯示預覽結果。
  const state = confirmState.status === 'idle' ? previewState : confirmState;
  const showPreview = state.status === 'preview' && state.preview.length > 0;

  return (
    <section className="mb-6 rounded-xl border border-indigo-100 bg-white p-4 shadow-sm">
      <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-gray-800">
        <ClipboardPaste className="h-4 w-4 text-indigo-600" />
        批次匯入衛福部額度分配（QP-LISTQP110）
      </h2>
      <p className="mb-3 text-sm text-gray-500">
        衛福部 LCMS 需登入且限制跨域，無法由本系統直接查詢。請在已登入的 LCMS 頁面用下方書籤取得 JSON，再貼回這裡比對匯入，
        系統會保留每個分配年月的額度並更新長者最新 BD03 額度。
      </p>

      <div className="mb-3 rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 text-sm text-indigo-900">
        <div className="mb-2 font-semibold">使用步驟</div>
        <ol className="ml-4 list-decimal space-y-1 text-xs leading-relaxed">
          <li>
            將這個按鈕
            <a
              href={BOOKMARKLET}
              draggable
              onClick={(event) => event.preventDefault()}
              className="mx-1 inline-block cursor-grab rounded-md bg-indigo-600 px-2 py-1 font-bold text-white"
            >
              抓取 BD03 額度 JSON
            </a>
            <strong>拖曳</strong>到瀏覽器書籤列（只需設定一次）。
          </li>
          <li>
            登入{' '}
            <a
              href={CSMS_QP110_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-0.5 font-medium underline"
            >
              衛福部 LCMS 額度分配頁面
              <ExternalLink className="h-3 w-3" />
            </a>
            ，查出要匯入的資料。
          </li>
          <li>點書籤 → 自動複製 JSON → 貼到下方欄位 → 先「預覽比對」再「確認匯入」。</li>
        </ol>
      </div>

      <form action={previewAction} className="space-y-2">
        <label htmlFor="bd03-json" className="block text-sm font-medium text-gray-700">
          貼上 filterQp110 回傳 JSON
        </label>
        <textarea
          id="bd03-json"
          name="jsonText"
          rows={5}
          value={jsonText}
          onChange={(event) => setJsonText(event.target.value)}
          placeholder='{"total":1,"rows":[{"caseno":"114B02837","name":"王小明","yyymm":11507,"ptype":"照顧及專業服務-月結額度","price":5290}]}'
          className="w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-xs"
        />
        <SubmitButton
          pendingText="比對中…"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          預覽比對
        </SubmitButton>
      </form>

      {state.message ? (
        <div
          className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${
            state.status === 'error'
              ? 'bg-red-50 text-red-700'
              : state.status === 'success'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-gray-50 text-gray-700'
          }`}
        >
          {state.status === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : state.status === 'error' ? (
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          ) : null}
          <span>
            {state.message}
            {state.skipped > 0 ? `（另有 ${state.skipped} 筆欄位不全已略過）` : ''}
          </span>
        </div>
      ) : null}

      {showPreview ? (
        <div className="mt-3">
          <div className="mb-2 overflow-x-auto rounded-lg border border-gray-100">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-gray-50 text-xs text-gray-600">
                <tr>
                  <th className="px-3 py-2">長者</th>
                  <th className="px-3 py-2">分配年月</th>
                  <th className="px-3 py-2">額度類型</th>
                  <th className="px-3 py-2 text-right">額度</th>
                  <th className="px-3 py-2">比對依據</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {state.preview.map((row, index) => (
                  <tr key={`${row.elderName}-${row.periodLabel}-${row.quotaType}-${index}`}>
                    <td className="px-3 py-2 font-medium text-gray-800">
                      {row.elderName}
                      {row.isClosed && <span className="ml-1 text-xs text-gray-500">已結案</span>}
                    </td>
                    <td className="px-3 py-2 text-gray-600">
                      {row.periodLabel}
                      <span className="ml-1 text-xs text-gray-400">({row.rocLabel})</span>
                    </td>
                    <td className="px-3 py-2 text-gray-600">{row.quotaType}</td>
                    <td className="px-3 py-2 text-right font-medium text-gray-800">
                      ${row.price.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-500">
                      {row.matchedBy === 'caseNumber' ? '個案編號' : '姓名'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form action={confirmAction}>
            <input type="hidden" name="jsonText" value={state.jsonText} />
            <SubmitButton
              pendingText="匯入中…"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              確認匯入 {state.preview.length} 筆
            </SubmitButton>
          </form>
        </div>
      ) : null}

      {state.unmatched.length > 0 ? (
        <details className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          <summary className="cursor-pointer text-sm font-medium text-amber-800">
            無法對應的 {state.unmatched.length} 筆（需人工確認）
          </summary>
          <ul className="mt-2 space-y-1 text-xs text-amber-900">
            {state.unmatched.map((row, index) => (
              <li key={`${row.name}-${row.periodLabel}-${index}`}>
                {row.name}｜{row.periodLabel}｜{row.quotaType}｜${row.price.toLocaleString()}｜
                {BD03_UNMATCHED_REASON_LABELS[row.reason]}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
