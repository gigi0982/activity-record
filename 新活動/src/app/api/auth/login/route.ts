import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  createSessionToken,
  verifyPassword,
} from '@/lib/auth';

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
    const user = await prisma.user.findUnique({ where: { name } });
    if (!user || !user.isActive) {
      return NextResponse.json({ success: false, message: '帳號或密碼錯誤' }, { status: 401 });
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      return NextResponse.json({ success: false, message: '帳號或密碼錯誤' }, { status: 401 });
    }

    const sessionUser = {
      id: user.id,
      name: user.name,
      role: user.role as 'superAdmin' | 'financeAdmin' | 'siteAdmin' | 'staff',
      siteId: user.siteId,
    };

    const token = await createSessionToken(sessionUser);
    const res = NextResponse.json({ success: true, user: sessionUser });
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
