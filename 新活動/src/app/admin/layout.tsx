import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/session';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user || (user.role !== 'superAdmin' && user.role !== 'financeAdmin')) notFound();

  return children;
}
