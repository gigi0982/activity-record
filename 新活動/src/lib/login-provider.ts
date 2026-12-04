import { prisma } from '@/lib/prisma';
import { sessionVersion, verifyPassword, verifyTrustedDeviceToken, type SessionUser } from '@/lib/auth';
import {
  requiresMandatoryTwoFactor,
  evaluateLoginLock,
  getNextFailedLoginState,
  isTwoFactorRequired,
  verifyTotpCode,
} from '@/lib/auth-security';

export type LoginFailureReason =
  | 'invalid_credentials'
  | 'account_locked'
  | 'two_factor_required'
  | 'two_factor_setup_required'
  | 'invalid_two_factor'
  | 'invalid_role'
  | 'provider_unavailable';

export interface LoginResult {
  success: boolean;
  user?: SessionUser;
  sessionVersion?: string;
  message?: string;
  failureReason?: LoginFailureReason;
  retryAfterSeconds?: number;
  twoFactorRequired?: boolean;
  twoFactorSetupRequired?: boolean;
  trustedDeviceEligible?: boolean;
  trustedDeviceUsed?: boolean;
}

type AuthProvider = 'local' | 'supabase';

interface AuthenticateOptions {
  otp?: string;
  trustedDeviceToken?: string;
  userAgent?: string | null;
}

interface SupabaseUserRow {
  id: string;
  name: string;
  role: string;
  site_id: string;
  password_hash: string;
  is_active?: boolean;
  two_factor_enabled?: boolean;
  two_factor_secret?: string | null;
}

function getAuthProvider(): AuthProvider {
  return process.env.AUTH_PROVIDER === 'supabase' ? 'supabase' : 'local';
}

function toSessionUser(row: {
  id: string;
  name: string;
  role: string;
  siteId?: string;
  site_id?: string;
}): SessionUser | null {
  if (
    row.role !== 'superAdmin' &&
    row.role !== 'financeAdmin' &&
    row.role !== 'siteAdmin' &&
    row.role !== 'staff'
  ) {
    return null;
  }

  const rawSiteId = typeof row.siteId === 'string' ? row.siteId : row.site_id;
  const siteId = rawSiteId === 'all' ? 'sanxing' : rawSiteId;
  if (!siteId) return null;

  return {
    id: row.id,
    name: row.name,
    role: row.role,
    siteId,
  };
}

async function loginWithLocal(
  name: string,
  password: string,
  options: AuthenticateOptions
): Promise<LoginResult> {
  const user = await prisma.user.findUnique({ where: { name } });
  if (!user || !user.isActive) {
    return { success: false, message: '帳號或密碼錯誤', failureReason: 'invalid_credentials' };
  }

  const lock = evaluateLoginLock({ lockedUntil: user.lockedUntil });
  if (lock.isLocked) {
    return {
      success: false,
      message: `登入失敗次數過多，帳號已暫時鎖定，請 ${Math.ceil(lock.retryAfterSeconds / 60)} 分鐘後再試`,
      failureReason: 'account_locked',
      retryAfterSeconds: lock.retryAfterSeconds,
    };
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    const nextState = getNextFailedLoginState({ failedLoginCount: user.failedLoginCount });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: nextState.failedLoginCount,
        lockedUntil: nextState.lockedUntil,
      },
    });

    return {
      success: false,
      message: nextState.lockedUntil ? '登入失敗次數過多，帳號已暫時鎖定 30 分鐘' : '帳號或密碼錯誤',
      failureReason: nextState.lockedUntil ? 'account_locked' : 'invalid_credentials',
      retryAfterSeconds: nextState.lockedUntil ? 30 * 60 : undefined,
    };
  }

  const sessionUser = toSessionUser(user);
  if (!sessionUser) {
    return { success: false, message: '帳號角色設定錯誤，請聯絡管理員', failureReason: 'invalid_role' };
  }

  const twoFactorConfigured = isTwoFactorRequired({
    twoFactorEnabled: user.twoFactorEnabled,
    twoFactorSecret: user.twoFactorSecret,
  });
  const shouldUseTwoFactor = sessionUser.role !== 'superAdmin' && twoFactorConfigured;

  if (requiresMandatoryTwoFactor(sessionUser.role) && !twoFactorConfigured) {
    return {
      success: false,
      user: sessionUser,
      message: '管理員帳號需先完成兩階段驗證設定',
      failureReason: 'two_factor_setup_required',
      twoFactorSetupRequired: true,
    };
  }

  let trustedDeviceUsed = false;
  if (shouldUseTwoFactor) {
    if (options.trustedDeviceToken) {
      trustedDeviceUsed = await verifyTrustedDeviceToken(options.trustedDeviceToken, {
        userId: user.id,
        userAgent: options.userAgent ?? null,
      });
    }

    if (!trustedDeviceUsed && !options.otp) {
      return {
        success: false,
        message: '請輸入兩階段驗證碼',
        failureReason: 'two_factor_required',
        twoFactorRequired: true,
      };
    }

    if (
      !trustedDeviceUsed &&
      !verifyTotpCode({ secret: user.twoFactorSecret || '', code: options.otp || '' })
    ) {
      return {
        success: false,
        message: '兩階段驗證碼錯誤',
        failureReason: 'invalid_two_factor',
        twoFactorRequired: true,
      };
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    },
  });

  return {
    success: true,
    user: sessionUser,
    sessionVersion: sessionVersion(user.passwordHash),
    twoFactorRequired: false,
    trustedDeviceEligible: shouldUseTwoFactor,
    trustedDeviceUsed,
  };
}

async function loginWithSupabase(
  name: string,
  password: string,
  options: AuthenticateOptions
): Promise<LoginResult> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      success: false,
      message: 'Supabase 設定不完整（缺少 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY）',
      failureReason: 'provider_unavailable',
    };
  }

  const queryName = encodeURIComponent(name);
  const response = await fetch(
    `${supabaseUrl}/rest/v1/users?name=eq.${queryName}&select=id,name,role,site_id,password_hash,is_active,two_factor_enabled,two_factor_secret&limit=1`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      cache: 'no-store',
    }
  );

  if (!response.ok) {
    return { success: false, message: 'Supabase 登入服務暫時無法使用', failureReason: 'provider_unavailable' };
  }

  const rows = (await response.json()) as SupabaseUserRow[];
  const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  if (!row || row.is_active === false) {
    return { success: false, message: '帳號或密碼錯誤', failureReason: 'invalid_credentials' };
  }

  const ok = await verifyPassword(password, row.password_hash || '');
  if (!ok) {
    return { success: false, message: '帳號或密碼錯誤', failureReason: 'invalid_credentials' };
  }

  const sessionUser = toSessionUser(row);
  if (!sessionUser) {
    return { success: false, message: '帳號角色設定錯誤，請聯絡管理員', failureReason: 'invalid_role' };
  }

  const twoFactorConfigured = isTwoFactorRequired({
    twoFactorEnabled: Boolean(row.two_factor_enabled),
    twoFactorSecret: row.two_factor_secret,
  });
  const shouldUseTwoFactor = sessionUser.role !== 'superAdmin' && twoFactorConfigured;

  if (requiresMandatoryTwoFactor(sessionUser.role) && !twoFactorConfigured) {
    return {
      success: false,
      user: sessionUser,
      message: '管理員帳號需先完成兩階段驗證設定',
      failureReason: 'two_factor_setup_required',
      twoFactorSetupRequired: true,
    };
  }

  let trustedDeviceUsed = false;
  if (shouldUseTwoFactor) {
    if (options.trustedDeviceToken) {
      trustedDeviceUsed = await verifyTrustedDeviceToken(options.trustedDeviceToken, {
        userId: row.id,
        userAgent: options.userAgent ?? null,
      });
    }

    if (!trustedDeviceUsed && !options.otp) {
      return {
        success: false,
        message: '請輸入兩階段驗證碼',
        failureReason: 'two_factor_required',
        twoFactorRequired: true,
      };
    }

    if (
      !trustedDeviceUsed &&
      !verifyTotpCode({ secret: row.two_factor_secret || '', code: options.otp || '' })
    ) {
      return {
        success: false,
        message: '兩階段驗證碼錯誤',
        failureReason: 'invalid_two_factor',
        twoFactorRequired: true,
      };
    }
  }

  return {
    success: true,
    user: sessionUser,
    sessionVersion: sessionVersion(row.password_hash),
    twoFactorRequired: false,
    trustedDeviceEligible: shouldUseTwoFactor,
    trustedDeviceUsed,
  };
}

export async function authenticateUser(
  name: string,
  password: string,
  options: AuthenticateOptions = {}
): Promise<LoginResult> {
  const provider = getAuthProvider();

  if (provider === 'supabase') {
    return loginWithSupabase(name, password, options);
  }

  return loginWithLocal(name, password, options);
}
