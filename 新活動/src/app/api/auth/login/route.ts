import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  createSessionToken,
} from '@/lib/auth';
import { authenticateUser } from '@/lib/login-provider';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let payload: { name?: string; password?: string } | null = null;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: '請輸入帳號和密碼' }, { status: 400 });
  }

  const name = String(payload?.name ?? '').trim();
  const password = String(payload?.password ?? '');

  if (!name || !password) {
    return NextResponse.json({ success: false, message: '請輸入帳號和密碼' }, { status: 400 });
  }

  try {
    const result = await authenticateUser(name, password);
    if (!result.success || !result.user) {
      return NextResponse.json(
        { success: false, message: result.message || '帳號或密碼錯誤' },
        { status: 401 }
      );
    }

    const token = await createSessionToken(result.user);
    const res = NextResponse.json({ success: true, user: result.user });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_MAX_AGE,
    });
    return res;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json(
      { success: false, message: '伺服器錯誤，請稍後再試' },
      { status: 500 }
    );
  }
}
