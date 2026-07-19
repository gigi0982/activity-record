import { NextResponse } from 'next/server';
import { SESSION_COOKIE, TWO_FACTOR_SETUP_COOKIE } from '@/lib/auth';

export async function POST() {
  const res = NextResponse.json({ success: true });
  for (const cookieName of [SESSION_COOKIE, TWO_FACTOR_SETUP_COOKIE]) {
    res.cookies.set(cookieName, '', {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
  }
  return res;
}
