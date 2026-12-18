import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildTotpProvisioningUri,
  generateTotpSecret,
  LOGIN_LOCK_DURATION_MS,
  LOGIN_LOCK_THRESHOLD,
  LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
  LOGIN_RATE_LIMIT_WINDOW_MS,
  buildLoginRateLimitKey,
  evaluateLoginLock,
  getClientIpFromHeaders,
  getNextFailedLoginState,
  isTwoFactorRequired,
  requiresMandatoryTwoFactor,
} from './auth-security';

describe('auth security helpers', () => {
  const now = new Date('2026-05-09T13:00:00.000Z');

  it('does not require 2FA by default', () => {
    assert.equal(isTwoFactorRequired({ twoFactorEnabled: false, twoFactorSecret: null }), false);
    assert.equal(isTwoFactorRequired({ twoFactorEnabled: false, twoFactorSecret: 'secret' }), false);
  });

  it('only requires 2FA when enabled and a secret exists', () => {
    assert.equal(isTwoFactorRequired({ twoFactorEnabled: true, twoFactorSecret: null }), false);
    assert.equal(isTwoFactorRequired({ twoFactorEnabled: true, twoFactorSecret: 'secret' }), true);
  });

  it('only keeps financeAdmin as a mandatory 2FA role', () => {
    assert.equal(requiresMandatoryTwoFactor('superAdmin'), false);
    assert.equal(requiresMandatoryTwoFactor('financeAdmin'), true);
    assert.equal(requiresMandatoryTwoFactor('siteAdmin'), false);
  });

  it('detects active login lock and exposes seconds remaining', () => {
    const result = evaluateLoginLock({ lockedUntil: new Date(now.getTime() + 30_000), now });

    assert.equal(result.isLocked, true);
    assert.equal(result.retryAfterSeconds, 30);
  });

  it('ignores expired login lock', () => {
    const result = evaluateLoginLock({ lockedUntil: new Date(now.getTime() - 1_000), now });

    assert.equal(result.isLocked, false);
    assert.equal(result.retryAfterSeconds, 0);
  });

  it('locks account after the configured failed login threshold', () => {
    const result = getNextFailedLoginState({ failedLoginCount: LOGIN_LOCK_THRESHOLD - 1, now });

    assert.equal(result.failedLoginCount, LOGIN_LOCK_THRESHOLD);
    assert.equal(result.lockedUntil?.toISOString(), new Date(now.getTime() + LOGIN_LOCK_DURATION_MS).toISOString());
  });

  it('keeps account unlocked before threshold', () => {
    const result = getNextFailedLoginState({ failedLoginCount: 1, now });

    assert.equal(result.failedLoginCount, 2);
    assert.equal(result.lockedUntil, null);
  });

  it('extracts client IP from forwarded headers without trusting all header content', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.10, 10.0.0.1',
      'x-real-ip': '198.51.100.1',
    });

    assert.equal(getClientIpFromHeaders(headers), '203.0.113.10');
  });

  it('builds rate limit keys without raw password or sensitive payload', () => {
    const key = buildLoginRateLimitKey({ ipAddress: '203.0.113.10', name: ' Admin ' });

    assert.equal(key, 'login:203.0.113.10:admin');
    assert.equal(LOGIN_RATE_LIMIT_MAX_ATTEMPTS, 10);
    assert.equal(LOGIN_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000);
  });

  it('creates a base32 totp secret and provisioning URI', () => {
    const secret = generateTotpSecret(10);
    const normalizedSecret = secret.replace(/\s/g, '');

    assert.match(normalizedSecret, /^[A-Z2-7]+$/);
    assert.ok(normalizedSecret.length >= 16);
    assert.match(
      buildTotpProvisioningUri({ secret, accountName: 'admin@example' }),
      /^otpauth:\/\/totp\//
    );
  });
});
