import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, isSessionStillValid, verifySessionToken, type SessionUser } from './auth';
import { prisma } from './prisma';

/** 從 cookie 取得當前登入使用者（Server Component / Route Handler 用） */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;
  // 簽章有效還不夠：帳號被停用或密碼被重設後，舊 session 立即作廢。
  const account = await prisma.user.findUnique({
    where: { id: session.id },
    select: { isActive: true, passwordHash: true },
  });
  if (!isSessionStillValid(session, account)) return null;
  return { id: session.id, name: session.name, role: session.role, siteId: session.siteId };
});

/** 強制要求登入，未登入則拋出（Server Action / Route Handler 用） */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error('登入已失效，請重新登入');
  return user;
}

/** 頁面用：未登入或 session 已作廢時導回登入頁。每個需登入的頁面都要呼叫（layout 在站內換頁時不會重跑）。 */
export async function requirePageUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}
