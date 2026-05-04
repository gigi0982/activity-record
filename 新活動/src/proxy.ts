import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySessionToken, type SessionUser } from '@/lib/auth';

const PUBLIC_PATHS = [
  '/login',
  '/api/auth/login',
  '/api/health',
  '/manifest.webmanifest',
  '/driver-pay',
  '/api/line/webhook',
  '/api/line-webhook',
  '/api/line/assign-driver',
  '/api/cron/driver-salary',
];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'))
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const user = token ? await verifySessionToken(token) : null;

  if (!user) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ success: false, message: '未登入' }, { status: 401 });
    }
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('from', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 據點隔離：/{site}/... 路徑需檢查權限
  const siteMatch = pathname.match(/^\/([^\/]+)(?:\/|$)/);
  if (siteMatch) {
    const siteId = siteMatch[1];
    const reserved = ['login', 'api', 'admin', 'logout'];
    if (!reserved.includes(siteId) && !canAccess(user, siteId)) {
      return NextResponse.redirect(new URL('/', request.url));
    }
  }

  return NextResponse.next();
}

function canAccess(user: SessionUser, siteId: string): boolean {
  if (user.role === 'superAdmin' || user.role === 'financeAdmin') return true;
  return user.siteId === siteId;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|pdf)$).*)'],
};
