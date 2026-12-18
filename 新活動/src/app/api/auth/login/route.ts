import { NextResponse, type NextRequest } from 'next/server';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  TRUSTED_DEVICE_COOKIE,
  TRUSTED_DEVICE_MAX_AGE,
  TWO_FACTOR_SETUP_COOKIE,
  TWO_FACTOR_SETUP_MAX_AGE,
  createTrustedDeviceToken,
  createTwoFactorSetupToken,
  createSessionToken,
} from '@/lib/auth';
import {
  buildLoginRateLimitKey,
  checkMemoryRateLimit,
  getClientIpFromHeaders,
  getUserAgentFromHeaders,
  resetMemoryRateLimit,
} from '@/lib/auth-security';
import { writeAuditLog } from '@/lib/audit-log';
import { authenticateUser } from '@/lib/login-provider';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';

async function recordLoginAttempt({
  name,
  ipAddress,
  userAgent,
  success,
  failureReason,
  rateLimited = false,
  locked = false,
}: {
  name: string;
  ipAddress: string;
  userAgent: string | null;
  success: boolean;
  failureReason?: string;
  rateLimited?: boolean;
  locked?: boolean;
}) {
  try {
    await prisma.loginAttempt.create({
      data: {
        name,
        ipAddress,
        userAgent,
        success,
        failureReason,
        rateLimited,
        locked,
      },
    });
  } catch (error) {
    console.error('[login-attempt] write failed', error);
  }
}

export async function POST(request: NextRequest) {
  const ipAddress = getClientIpFromHeaders(request.headers);
  const userAgent = getUserAgentFromHeaders(request.headers);
  let payload: { name?: string; password?: string; otp?: string; rememberDevice?: boolean } | null = null;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: '請輸入帳號和密碼' }, { status: 400 });
  }

  const name = String(payload?.name ?? '').trim();
  const password = String(payload?.password ?? '');
  const otp = String(payload?.otp ?? '').trim();
  const rememberDevice = payload?.rememberDevice === true;

  if (!name || !password) {
    return NextResponse.json({ success: false, message: '請輸入帳號和密碼' }, { status: 400 });
  }

  const rateLimitKey = buildLoginRateLimitKey({ ipAddress, name });
  const rateLimit = checkMemoryRateLimit({ key: rateLimitKey });
  if (!rateLimit.allowed) {
    await recordLoginAttempt({
      name,
      ipAddress,
      userAgent,
      success: false,
      failureReason: 'rate_limited',
      rateLimited: true,
    });
    await writeAuditLog({
      action: 'auth.login.rate_limited',
      ipAddress,
      userAgent,
      metadata: { name, count: rateLimit.count },
      severity: 'warning',
    });

    return NextResponse.json(
      { success: false, message: '登入嘗試過於頻繁，請稍後再試' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } }
    );
  }

  try {
    const result = await authenticateUser(name, password, {
      otp: otp || undefined,
      trustedDeviceToken: request.cookies.get(TRUSTED_DEVICE_COOKIE)?.value,
      userAgent,
    });
    if (!result.success || !result.user || !result.sessionVersion) {
      await recordLoginAttempt({
        name,
        ipAddress,
        userAgent,
        success: false,
        failureReason: result.failureReason || 'invalid_credentials',
        locked: result.failureReason === 'account_locked',
      });
      await writeAuditLog({
        action: result.twoFactorSetupRequired
          ? 'auth.login.2fa_setup_required'
          : result.twoFactorRequired
            ? 'auth.login.2fa_required'
            : 'auth.login.failed',
        ipAddress,
        userAgent,
        metadata: { name, failureReason: result.failureReason },
        severity: result.failureReason === 'account_locked' ? 'critical' : 'warning',
      });

      const status = result.failureReason === 'account_locked' ? 423 : 401;
      const headers = result.retryAfterSeconds ? { 'Retry-After': String(result.retryAfterSeconds) } : undefined;
      const response = NextResponse.json(
        {
          success: false,
          message: result.message || '帳號或密碼錯誤',
          twoFactorRequired: result.twoFactorRequired || false,
          twoFactorSetupRequired: result.twoFactorSetupRequired || false,
        },
        { status: result.twoFactorSetupRequired ? 403 : status, headers }
      );
      if (result.twoFactorSetupRequired && result.user) {
        const setupToken = await createTwoFactorSetupToken(result.user.id);
        response.cookies.set(TWO_FACTOR_SETUP_COOKIE, setupToken, {
          httpOnly: true,
          sameSite: 'strict',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: TWO_FACTOR_SETUP_MAX_AGE,
        });
      }
      return response;
    }

    resetMemoryRateLimit(rateLimitKey);
    await recordLoginAttempt({ name, ipAddress, userAgent, success: true });
    await writeAuditLog({
      action: 'auth.login.success',
      user: result.user,
      ipAddress,
      userAgent,
      metadata: {
        twoFactorUsed: Boolean(otp),
        trustedDeviceUsed: Boolean(result.trustedDeviceUsed),
        rememberDevice: result.trustedDeviceEligible ? rememberDevice : false,
      },
    });

    const token = await createSessionToken(result.user, result.sessionVersion);
    const res = NextResponse.json({ success: true, user: result.user });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_MAX_AGE,
    });
    res.cookies.delete(TWO_FACTOR_SETUP_COOKIE);
    if (result.trustedDeviceEligible) {
      if (rememberDevice) {
        const trustedDeviceToken = await createTrustedDeviceToken({
          userId: result.user.id,
          userAgent,
        });
        res.cookies.set(TRUSTED_DEVICE_COOKIE, trustedDeviceToken, {
          httpOnly: true,
          sameSite: 'strict',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: TRUSTED_DEVICE_MAX_AGE,
        });
      } else {
        res.cookies.set(TRUSTED_DEVICE_COOKIE, '', {
          httpOnly: true,
          sameSite: 'strict',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: 0,
        });
      }
    }
    return res;
  } catch (err) {
    console.error('Login error:', err);
    await writeAuditLog({
      action: 'auth.login.error',
      ipAddress,
      userAgent,
      metadata: { name },
      severity: 'critical',
    });
    return NextResponse.json(
      { success: false, message: '伺服器錯誤，請稍後再試' },
      { status: 500 }
    );
  }
}
