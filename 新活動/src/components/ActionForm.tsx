'use client';

import { useActionState, useEffect, useRef, useState } from 'react';

/**
 * 一般表單的儲存失敗提示：顯示 server action 回傳的中文原因，並保留剛填的內容。
 * action 請用 returnFormError 包起來；成功導向（redirect）照常運作。
 */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: (formData: FormData) => Promise<void | { errorMessage?: string }>;
  children: React.ReactNode;
  className?: string;
}) {
  const failedRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [dismissed, setDismissed] = useState(false);
  const [errorMessage, formAction] = useActionState(async (_previous: string, formData: FormData) => {
    failedRef.current = false;
    setDismissed(false);
    const result = await action(formData);
    failedRef.current = Boolean(result && result.errorMessage);
    return (result && result.errorMessage) || '';
  }, '');

  useEffect(() => {
    // React 在 form action 結束後會重設表單；失敗時擋下來。重設發生在 commit 期間，只能用原生事件。
    const form = formRef.current;
    const keepInputAfterFailure = (event: Event) => {
      if (failedRef.current) event.preventDefault();
    };
    form?.addEventListener('reset', keepInputAfterFailure);
    return () => form?.removeEventListener('reset', keepInputAfterFailure);
  }, []);

  return (
    <form ref={formRef} action={formAction} className={className}>
      {errorMessage && !dismissed ? (
        <div
          role="alert"
          className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-2xl items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-base font-semibold text-red-700 shadow-lg"
        >
          <span className="flex-1">⚠️ {errorMessage}</span>
          {/* 提示框浮在畫面上方，要能收起來才按得到底下的欄位與儲存鈕。 */}
          <button type="button" onClick={() => setDismissed(true)} className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1 text-sm">
            關閉
          </button>
        </div>
      ) : null}
      {children}
    </form>
  );
}
