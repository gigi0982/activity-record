import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/session';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requirePageUser();
  if (user.role !== 'superAdmin' && user.role !== 'financeAdmin') notFound();

  return children;
}
