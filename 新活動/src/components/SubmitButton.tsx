'use client';

import { useFormStatus } from 'react-dom';

export function SubmitButton({
  children,
  pendingText = '處理中…',
  className,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={className}>
      {pending ? pendingText : children}
    </button>
  );
}
