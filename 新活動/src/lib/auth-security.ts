import { createHmac, randomBytes } from 'node:crypto';

export const LOGIN_LOCK_THRESHOLD = 5;
export const LOGIN_LOCK_DURATION_MS = 30 * 60 * 1000;
export const LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 10;
export const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const TOTP_BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function requiresMandatoryTwoFactor(role: string) {
  return role === 'financeAdmin';
}

export function isTwoFactorRequired({
  twoFactorEnabled,
  twoFactorSecret,
}: {
  twoFactorEnabled: boolean;
  twoFactorSecret?: string | null;
}) {
  return Boolean(twoFactorEnabled && twoFactorSecret);
}

export function generateTotpSecret(byteLength = 20) {
  const bytes = randomBytes(byteLength);
  let bits = '';
  for (const value of bytes) {
    bits += value.toString(2).padStart(8, '0');
  }

  let output = '';
  for (let index = 0; index < bits.length; index += 5) {
    const chunk = bits.slice(index, index + 5).padEnd(5, '0');
    output += TOTP_BASE32_ALPHABET[Number.parseInt(chunk, 2)];
  }

  return output.replace(/(.{4})/g, '$1 ').trim();
}

export function buildTotpProvisioningUri({
  secret,
  accountName,
  issuer = '活動紀錄',
}: {
  secret: string;
  accountName: string;
  issuer?: string;
}) {
  const normalizedSecret = secret.replace(/\s/g, '');
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const issuerParam = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${normalizedSecret}&issuer=${issuerParam}&algorithm=SHA1&digits=6&period=30`;
}

export function evaluateLoginLock({
  lockedUntil,
  now = new Date(),
}: {
  lockedUntil?: Date | string | null;
  now?: Date;
}) {
  if (!lockedUntil) return { isLocked: false, retryAfterSeconds: 0 };
  const lockedUntilDate = lockedUntil instanceof Date ? lockedUntil : new Date(lockedUntil);
  const remainingMs = lockedUntilDate.getTime() - now.getTime();
  if (remainingMs <= 0) return { isLocked: false, retryAfterSeconds: 0 };
  return { isLocked: true, retryAfterSeconds: Math.ceil(remainingMs / 1000) };
}

export function getNextFailedLoginState({
  failedLoginCount,
  now = new Date(),
}: {
  failedLoginCount: number;
  now?: Date;
}) {
  const nextCount = failedLoginCount + 1;
  return {
    failedLoginCount: nextCount,
    lockedUntil: nextCount >= LOGIN_LOCK_THRESHOLD ? new Date(now.getTime() + LOGIN_LOCK_DURATION_MS) : null,
  };
}

export function getClientIpFromHeaders(headers: Headers) {
  const forwardedFor = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwardedFor || headers.get('x-real-ip')?.trim() || 'unknown';
}

export function getUserAgentFromHeaders(headers: Headers) {
  return headers.get('user-agent')?.slice(0, 500) || null;
}

export function buildLoginRateLimitKey({ ipAddress, name }: { ipAddress: string; name: string }) {
  return `login:${ipAddress}:${name.trim().toLowerCase()}`;
}

const memoryRateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function checkMemoryRateLimit({
  key,
  now = Date.now(),
  maxAttempts = LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
  windowMs = LOGIN_RATE_LIMIT_WINDOW_MS,
}: {
  key: string;
  now?: number;
  maxAttempts?: number;
  windowMs?: number;
}) {
  const existing = memoryRateLimitStore.get(key);
  const state = !existing || existing.resetAt <= now ? { count: 0, resetAt: now + windowMs } : existing;
  state.count += 1;
  memoryRateLimitStore.set(key, state);
  const retryAfterSeconds = Math.max(1, Math.ceil((state.resetAt - now) / 1000));

  return {
    allowed: state.count <= maxAttempts,
    count: state.count,
    retryAfterSeconds,
  };
}

export function resetMemoryRateLimit(key: string) {
  memoryRateLimitStore.delete(key);
}

function base32ToBuffer(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const normalized = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const char of normalized) {
    const value = alphabet.indexOf(char);
    if (value < 0) continue;
    bits += value.toString(2).padStart(5, '0');
  }

  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

function generateTotpCode({ secret, timeStep }: { secret: string; timeStep: number }) {
  const key = base32ToBuffer(secret);
  if (key.length === 0) return null;

  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(timeStep));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode({
  secret,
  code,
  now = Date.now(),
  window = 1,
}: {
  secret: string;
  code: string;
  now?: number;
  window?: number;
}) {
  const normalizedCode = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(normalizedCode)) return false;

  const currentStep = Math.floor(now / 30_000);
  for (let offset = -window; offset <= window; offset += 1) {
    const expected = generateTotpCode({ secret, timeStep: currentStep + offset });
    if (expected === normalizedCode) return true;
  }
  return false;
}
