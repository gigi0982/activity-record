'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { CheckCircle2, FileSpreadsheet, UploadCloud, AlertTriangle } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';
import { initialImportState, type ImportState } from './state';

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
  // 預覽與確認共用一份狀態：確認時主檔已改變的話，畫面要換成確認動作回傳的最新預覽。
  const [state, run] = useActionState(async (previous: ImportState, formData: FormData) => {
    if (!formData.has('payload')) return previewAction(initialImportState, formData);
    const next = await commitAction(initialImportState, formData);
    // 確認失敗而沒帶回資料時保留原本的預覽；重新比對的結果不含分頁名稱。
    return next.rows.length
      ? { ...next, sheetName: previous.sheetName }
      : { ...previous, status: next.status, message: next.message };
  }, initialState);
  const payload = JSON.stringify(
    state.rows.map((row) => {
      const payloadRow: Record<string, unknown> = { ...row };
      delete payloadRow.action;
      delete payloadRow.warning;
      delete payloadRow.reopen;
      return payloadRow;
    })
  );

  const done = state.status === 'success';
  const reopening = done ? [] : state.rows.filter((row) => row.reopen);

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
        <form action={run} className="grid gap-3 md:grid-cols-[1fr_auto]">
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

      {state.rows.length > 0 && (
        <section className="rounded-xl bg-white p-5 shadow-sm">
          {/* 放在「確認匯入」上方：清冊列數多時，只標在表格裡容易漏看。 */}
          {reopening.length > 0 && (
            <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                請先核對：下列 {reopening.length} 列會讓結案或停用中的長者回到在案名單
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {reopening.map((row, index) => (
                  <li key={index}>
                    {row.name}（{row.caseNumber || '無案號'}）：{row.reopen}
                  </li>
                ))}
              </ul>
              <p className="mt-2">如果不是返案，請先從清冊移除該列，再重新上傳。</p>
            </div>
          )}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-800">匯入預覽</h2>
              <p className="mt-1 text-sm text-gray-500">
                {state.sheetName}：共 {state.summary.total} 筆，新增 {state.summary.create} 筆，更新{' '}
                {state.summary.update} 筆{state.summary.skip ? `，略過 ${state.summary.skip} 筆（原因見狀態欄）` : ''}。
              </p>
            </div>
            {!done && (
              <form action={run}>
                <input type="hidden" name="payload" value={payload} />
                <input type="hidden" name="seenReopen" value={JSON.stringify(state.rows.map((row) => row.reopen))} />
                <SubmitButton
                  pendingText="匯入中…"
                  className="rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  確認匯入
                </SubmitButton>
              </form>
            )}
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
                {state.rows.map((row, index) => (
                  <tr key={`${row.caseNumber || row.name}-${index}`} className="align-top">
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          row.action === 'create'
                            ? 'bg-emerald-50 text-emerald-700'
                            : row.action === 'skip'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {row.action === 'create' ? '新增' : row.action === 'skip' ? '略過' : '更新'}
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

      {done && (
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
