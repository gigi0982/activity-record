'use client';

import type { ButtonHTMLAttributes } from 'react';
import { useFormStatus } from 'react-dom';

export function SubmitButton({
  children,
  pendingText = '處理中…',
  className,
  disabled,
  ...props
}: {
  children: React.ReactNode;
  pendingText?: string;
  className: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'children' | 'className'>) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || disabled} aria-busy={pending} className={className} {...props}>
      {pending ? pendingText : children}
    </button>
  );
}
