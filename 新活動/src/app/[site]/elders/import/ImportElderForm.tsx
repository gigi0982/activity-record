'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { CheckCircle2, FileSpreadsheet, UploadCloud, AlertTriangle } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';
import type { ImportState } from './state';

type ImportAction = (state: ImportState, formData: FormData) => Promise<ImportState>;

export function ImportElderForm({
  siteId,
  initialState,
  previewAction,
  commitAction,
}: {
  siteId: string;
  initialState: ImportState;
  previewAction: ImportAction;
  commitAction: ImportAction;
}) {
  const [previewState, runPreview] = useActionState(previewAction, initialState);
  const [commitState, runCommit] = useActionState(commitAction, initialState);
  const state = commitState.status === 'success' || commitState.status === 'error' ? commitState : previewState;
  const payload = JSON.stringify(
    previewState.rows.map((row) => {
      const payloadRow: Record<string, unknown> = { ...row };
      delete payloadRow.action;
      delete payloadRow.warning;
      return payloadRow;
    })
  );

  return (
    <div className="space-y-4">
      <section className="rounded-xl bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start gap-3">
          <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-semibold text-gray-800">上傳 115 年服務中個案清冊</h2>
            <p className="mt-1 text-sm text-gray-500">
              系統會自動讀取檔案中的「服務中」清冊分頁，匯入個案編號、收案日期、姓名、生日、CMS/CDR、來源、醫院、興趣與個案特性。
            </p>
          </div>
        </div>
        <form action={runPreview} className="grid gap-3 md:grid-cols-[1fr_auto]">
          <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 px-4 py-5 text-center hover:bg-emerald-50">
            <UploadCloud className="mb-2 h-6 w-6 text-emerald-600" />
            <span className="text-sm font-medium text-gray-700">選擇 .xlsx 檔案</span>
            <span className="mt-1 text-xs text-gray-500">預覽不會寫入資料庫</span>
            <input name="file" type="file" accept=".xlsx" required className="sr-only" />
          </label>
          <SubmitButton
            pendingText="解析中…"
            className="min-h-12 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60 md:self-center"
          >
            解析預覽
          </SubmitButton>
        </form>
      </section>

      {state.message && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            state.status === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {state.status === 'error' ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          {state.message}
        </div>
      )}

      {previewState.status === 'preview' && (
        <section className="rounded-xl bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-800">匯入預覽</h2>
              <p className="mt-1 text-sm text-gray-500">
                {previewState.sheetName}：共 {previewState.summary.total} 筆，新增 {previewState.summary.create} 筆，更新{' '}
                {previewState.summary.update} 筆。
              </p>
            </div>
            <form action={runCommit}>
              <input type="hidden" name="payload" value={payload} />
              <SubmitButton
                pendingText="匯入中…"
                className="rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                確認匯入
              </SubmitButton>
            </form>
          </div>
          <div className="overflow-x-auto rounded-xl border border-gray-100">
            <table className="min-w-[960px] w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-3 py-2">狀態</th>
                  <th className="px-3 py-2">個案編號</th>
                  <th className="px-3 py-2">姓名</th>
                  <th className="px-3 py-2">收案日期</th>
                  <th className="px-3 py-2">生日</th>
                  <th className="px-3 py-2">CMS/CDR</th>
                  <th className="px-3 py-2">來源 / 醫院</th>
                  <th className="px-3 py-2">興趣</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {previewState.rows.map((row, index) => (
                  <tr key={`${row.caseNumber || row.name}-${index}`} className="align-top">
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          row.action === 'create'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {row.action === 'create' ? '新增' : '更新'}
                      </span>
                      {row.warning ? <div className="mt-1 text-xs text-orange-600">{row.warning}</div> : null}
                    </td>
                    <td className="px-3 py-2 text-gray-600">{row.caseNumber || '—'}</td>
                    <td className="px-3 py-2 font-medium text-gray-900">{row.name}</td>
                    <td className="px-3 py-2 text-gray-600">{row.intakeDate || '—'}</td>
                    <td className="px-3 py-2 text-gray-600">{row.birthDate || '—'}</td>
                    <td className="px-3 py-2 text-gray-600">
                      CMS {row.cmsLevel || '—'} / CDR {row.cdrLevel || '—'}
                    </td>
                    <td className="px-3 py-2 text-gray-600">
                      <div>{row.caseSource || '—'}</div>
                      <div className="text-xs text-gray-400">{row.followUpHospital || '—'}</div>
                    </td>
                    <td className="px-3 py-2 text-gray-600">
                      <div>動態：{row.dynamicInterests.join('、') || '—'}</div>
                      <div>靜態：{row.staticInterests.join('、') || '—'}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {commitState.status === 'success' && (
        <Link
          href={`/${siteId}/reports/evaluation-forms?year=115&form=intake`}
          className="block rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm font-medium text-sky-700 hover:bg-sky-100"
        >
          前往評鑑表單查看 115 年收案清冊 →
        </Link>
      )}
    </div>
  );
}
