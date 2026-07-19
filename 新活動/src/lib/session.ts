import { cache } from 'react';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, verifySessionToken, type SessionUser } from './auth';

/** 從 cookie 取得當前登入使用者（Server Component / Route Handler 用） */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
});

/** 強制要求登入，未登入則拋出 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return user;
}
