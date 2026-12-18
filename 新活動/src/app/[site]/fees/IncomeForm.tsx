'use client';

import { useActionState } from 'react';
import { TriangleAlert, CheckCircle2 } from 'lucide-react';
import { SubmitButton } from '@/components/SubmitButton';

export type IncomeFormState = { status: 'idle' | 'success' | 'error'; message: string | null };

export const initialIncomeFormState: IncomeFormState = { status: 'idle', message: null };

// 先前這張表單直接呼叫 server action，驗證或權限失敗時會拋出未捕捉錯誤導致整頁壞掉
// （使用者看到的「跳掉、不能 key」）。改成用 useActionState 把錯誤顯示在表單上。
export function IncomeForm({
  action,
  categories,
  defaultDate,
}: {
  action: (prevState: IncomeFormState, formData: FormData) => Promise<IncomeFormState>;
  categories: string[];
  defaultDate: string;
}) {
  const [state, formAction] = useActionState(action, initialIncomeFormState);

  return (
    <form action={formAction} className="mb-4 space-y-3 rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-gray-800">新增收入</h2>
      <input type="hidden" name="type" value="income" />

      {state.message ? (
        <div
          className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium ${
            state.status === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
          }`}
          role="status"
        >
          {state.status === 'error' ? (
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{state.message}</span>
        </div>
      ) : null}

      {categories.length === 0 ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          目前的帳號權限無法登記收入，請改由管理員操作。
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <select
              name="category"
              aria-label="收入分類"
              required
              defaultValue=""
              className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base"
            >
              <option value="" disabled>
                分類…
              </option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            <input
              type="number"
              name="amount"
              aria-label="收入金額"
              placeholder="金額…"
              inputMode="decimal"
              min="0"
              step="0.01"
              required
              className="min-h-11 rounded-xl border border-gray-300 px-3 py-2 text-base"
            />
          </div>
          <input
            type="date"
            name="date"
            aria-label="收入日期"
            required
            defaultValue={defaultDate}
            className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
          />
          <input
            name="description"
            aria-label="收入備註"
            placeholder="備註（選填）…"
            className="min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-base"
          />
          <SubmitButton
            pendingText="新增中…"
            className="min-h-12 w-full rounded-xl bg-emerald-600 py-3 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            新增收入
          </SubmitButton>
        </>
      )}
    </form>
  );
}
