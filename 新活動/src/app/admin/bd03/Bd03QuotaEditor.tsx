'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/SubmitButton';
import { updateBd03Quota } from './actions';
import { initialBd03QuotaActionState } from './state';

export function Bd03QuotaEditor({
  elderId,
  initialQuota,
}: {
  elderId: string;
  initialQuota: number | null;
}) {
  const [state, formAction] = useActionState(updateBd03Quota, initialBd03QuotaActionState);
  const quotaText = state.status === 'idle' ? (initialQuota === null ? '' : String(initialQuota)) : state.formQuotaText;

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="elderId" value={elderId} />
      <div className="flex flex-wrap items-center gap-2">
        <input
          key={`${state.status}-${quotaText}`}
          name="bd03Quota"
          type="number"
          min="0"
          step="0.01"
          defaultValue={quotaText}
          placeholder="留空代表未設定"
          className="w-36 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800"
        />
        <SubmitButton
          pendingText="儲存中…"
          className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          儲存
        </SubmitButton>
      </div>
      {state.message ? (
        <div
          className={`text-xs ${
            state.status === 'error' ? 'text-red-600' : state.status === 'success' ? 'text-emerald-700' : 'text-gray-500'
          }`}
        >
          {state.message}
        </div>
      ) : (
        <div className="text-xs text-gray-400">留空可清除額度設定</div>
      )}
    </form>
  );
}
