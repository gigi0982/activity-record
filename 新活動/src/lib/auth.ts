import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';

export const SESSION_COOKIE = 'auth_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days
export const TWO_FACTOR_SETUP_COOKIE = 'two_factor_setup';
export const TWO_FACTOR_SETUP_MAX_AGE = 60 * 15; // 15 minutes
export const TRUSTED_DEVICE_COOKIE = 'trusted_device';
export const TRUSTED_DEVICE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export interface SessionUser {
  id: string;
  name: string;
  role: 'superAdmin' | 'financeAdmin' | 'siteAdmin' | 'staff';
  siteId: string;
}

type TwoFactorSetupPayload = {
  type: 'two-factor-setup';
  userId: string;
};

type TrustedDevicePayload = {
  type: 'trusted-device';
  userId: string;
  userAgentHash: string;
};

function getAuthSecretValues() {
  const values = [process.env.AUTH_SECRET, process.env.AUTH_SECRET_PREVIOUS]
    .flatMap((value) => String(value || '').split(','))
    .map((value) => value.trim())
    .filter((value) => value.length >= 16);

  if (values.length === 0) {
    throw new Error('AUTH_SECRET is not set or too short');
  }

  return values;
}

function getPrimaryAuthSecret(): Uint8Array {
  return new TextEncoder().encode(getAuthSecretValues()[0]);
}

function buildTrustedDeviceUserAgentHash(userAgent: string | null): string {
  return createHash('sha256').update(String(userAgent || '')).digest('hex');
}

/** 密碼雜湊的指紋：重設密碼後指紋改變，舊 session 即失效（不需新增資料庫欄位）。 */
export function sessionVersion(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16);
}

/** 帳號仍啟用、且密碼自簽發後未重設，session 才有效。 */
export function isSessionStillValid(
  session: { sv?: string },
  account: { isActive: boolean; passwordHash: string } | null
): boolean {
  return Boolean(account?.isActive && session.sv === sessionVersion(account.passwordHash));
}

export async function createSessionToken(user: SessionUser, version: string): Promise<string> {
  return await new SignJWT({ ...user, sv: version })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(getPrimaryAuthSecret());
}

export async function verifySessionToken(token: string): Promise<(SessionUser & { sv?: string }) | null> {
  for (const secret of getAuthSecretValues()) {
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
      return payload as unknown as SessionUser & { sv?: string };
    } catch {}
  }
  return null;
}

export async function createTwoFactorSetupToken(userId: string): Promise<string> {
  return await new SignJWT({ type: 'two-factor-setup', userId } satisfies TwoFactorSetupPayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${TWO_FACTOR_SETUP_MAX_AGE}s`)
    .sign(getPrimaryAuthSecret());
}

export async function verifyTwoFactorSetupToken(token: string): Promise<TwoFactorSetupPayload | null> {
  for (const secret of getAuthSecretValues()) {
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
      if (payload.type !== 'two-factor-setup' || typeof payload.userId !== 'string') continue;
      return { type: 'two-factor-setup', userId: payload.userId };
    } catch {}
  }
  return null;
}

export async function createTrustedDeviceToken({
  userId,
  userAgent,
}: {
  userId: string;
  userAgent: string | null;
}): Promise<string> {
  return await new SignJWT({
    type: 'trusted-device',
    userId,
    userAgentHash: buildTrustedDeviceUserAgentHash(userAgent),
  } satisfies TrustedDevicePayload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${TRUSTED_DEVICE_MAX_AGE}s`)
    .sign(getPrimaryAuthSecret());
}

export async function verifyTrustedDeviceToken(
  token: string,
  {
    userId,
    userAgent,
  }: {
    userId: string;
    userAgent: string | null;
  }
): Promise<boolean> {
  const expectedUserAgentHash = buildTrustedDeviceUserAgentHash(userAgent);
  for (const secret of getAuthSecretValues()) {
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
      if (payload.type !== 'trusted-device' || typeof payload.userId !== 'string') continue;
      if (typeof payload.userAgentHash !== 'string') continue;
      return payload.userId === userId && payload.userAgentHash === expectedUserAgentHash;
    } catch {}
  }
  return false;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** 檢查使用者是否能存取指定據點 */
export function canAccessSite(user: SessionUser, siteId: string): boolean {
  if (user.role === 'superAdmin' || user.role === 'financeAdmin') return true;
  return user.siteId === siteId;
}
