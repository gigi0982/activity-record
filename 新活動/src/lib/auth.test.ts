import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { createTrustedDeviceToken, verifyTrustedDeviceToken } from './auth';

describe('auth tokens', () => {
  const originalAuthSecret = process.env.AUTH_SECRET;
  const originalPreviousSecret = process.env.AUTH_SECRET_PREVIOUS;

  it('accepts a trusted-device token for the same user and browser', async () => {
    process.env.AUTH_SECRET = '0123456789abcdef0123456789abcdef';
    delete process.env.AUTH_SECRET_PREVIOUS;

    const token = await createTrustedDeviceToken({
      userId: 'user-1',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/136.0.0.0 Safari/537.36',
    });

    const verified = await verifyTrustedDeviceToken(token, {
      userId: 'user-1',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/136.0.0.0 Safari/537.36',
    });

    assert.equal(verified, true);
  });

  it('rejects a trusted-device token for a different browser fingerprint', async () => {
    process.env.AUTH_SECRET = '0123456789abcdef0123456789abcdef';
    delete process.env.AUTH_SECRET_PREVIOUS;

    const token = await createTrustedDeviceToken({
      userId: 'user-1',
      userAgent: 'Browser A',
    });

    const verified = await verifyTrustedDeviceToken(token, {
      userId: 'user-1',
      userAgent: 'Browser B',
    });

    assert.equal(verified, false);
  });

  it('rejects a trusted-device token for a different user', async () => {
    process.env.AUTH_SECRET = '0123456789abcdef0123456789abcdef';
    delete process.env.AUTH_SECRET_PREVIOUS;

    const token = await createTrustedDeviceToken({
      userId: 'user-1',
      userAgent: 'Browser A',
    });

    const verified = await verifyTrustedDeviceToken(token, {
      userId: 'user-2',
      userAgent: 'Browser A',
    });

    assert.equal(verified, false);
  });

  after(() => {
    process.env.AUTH_SECRET = originalAuthSecret;
    if (originalPreviousSecret === undefined) {
      delete process.env.AUTH_SECRET_PREVIOUS;
      return;
    }
    process.env.AUTH_SECRET_PREVIOUS = originalPreviousSecret;
  });
});
