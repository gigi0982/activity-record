'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/SubmitButton';
import { testDriverLineRecipientState, type DriverLineTestState } from './actions';

const initialState: DriverLineTestState = { status: 'idle' };

export function DriverLineTestButton({
  siteId,
  recipientId,
}: {
  siteId: string;
  recipientId: string;
}) {
  const [state, formAction] = useActionState(testDriverLineRecipientState, initialState);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="siteId" value={siteId} />
      <input type="hidden" name="recipientId" value={recipientId} />
      <SubmitButton
        pendingText="發送中…"
        className="rounded-lg border border-green-200 bg-white px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        測試訊息
      </SubmitButton>
      {state.status !== 'idle' ? (
        <div
          aria-live="polite"
          className={
            state.status === 'success'
              ? 'max-w-52 text-right text-xs font-medium text-emerald-700'
              : 'max-w-52 text-right text-xs font-medium text-red-600'
          }
        >
          {state.message}
        </div>
      ) : null}
    </form>
  );
}
