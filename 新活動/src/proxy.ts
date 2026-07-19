import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySessionToken, type SessionUser } from '@/lib/auth';

const PUBLIC_PATHS = [
  '/login',
  '/setup-2fa',
  '/api/auth/login',
  '/api/health',
  '/manifest.webmanifest',
  '/driver-pay',
  '/api/line/webhook',
  '/api/line/family-webhook',
  '/api/line/accounting-webhook',
  '/api/line-webhook',
  '/api/line/assign-driver',
  '/api/cron/driver-salary',
  '/survey',
  '/api/survey',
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

  if (!isCsrfSafeRequest(request) && !isTrustedServerActionRequest(request) && !passesSameOriginCheck(request)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ success: false, message: 'CSRF 驗證失敗' }, { status: 403 });
    }
    return new NextResponse('CSRF validation failed', { status: 403 });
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

function isCsrfSafeRequest(request: NextRequest) {
  return request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS';
}

function isTrustedServerActionRequest(request: NextRequest) {
  return request.headers.has('next-action');
}

function passesSameOriginCheck(request: NextRequest) {
  const requestOrigin = request.nextUrl.origin;
  const origin = request.headers.get('origin');
  if (origin) return origin === requestOrigin;

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).origin === requestOrigin;
    } catch {
      return false;
    }
  }

  const fetchSite = request.headers.get('sec-fetch-site');
  return fetchSite === 'same-origin' || fetchSite === 'same-site' || fetchSite === 'none';
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|pdf)$).*)'],
};
