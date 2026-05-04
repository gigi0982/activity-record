'use client';

import { useActionState } from 'react';

export function ElderFormWrapper({
  children,
  action,
}: {
  children: React.ReactNode;
  action: (formData: FormData) => Promise<void>;
}) {
  const [errorMessage, formAction] = useActionState(
    async (_prevState: string | null, formData: FormData): Promise<string | null> => {
      try {
        await action(formData);
        return null;
      } catch (e) {
        // Re-throw Next.js internal errors (redirect, not-found, etc.)
        if (
          e &&
          typeof e === 'object' &&
          'digest' in e &&
          typeof (e as { digest?: string }).digest === 'string' &&
          ((e as { digest: string }).digest.startsWith('NEXT_REDIRECT') ||
            (e as { digest: string }).digest.startsWith('NEXT_NOT_FOUND'))
        ) {
          throw e;
        }
        return e instanceof Error ? e.message : '儲存失敗，請重試。';
      }
    },
    null
  );

  function handleKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    if (
      e.key === 'Enter' &&
      e.target instanceof HTMLElement &&
      e.target.tagName !== 'TEXTAREA' &&
      !(e.target instanceof HTMLButtonElement && e.target.type === 'submit') &&
      !(e.target instanceof HTMLInputElement && e.target.type === 'submit')
    ) {
      e.preventDefault();
    }
  }

  return (
    <form action={formAction} onKeyDown={handleKeyDown} className="space-y-4">
      {errorMessage ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          ⚠️ {errorMessage}
        </div>
      ) : null}
      {children}
    </form>
  );
}
