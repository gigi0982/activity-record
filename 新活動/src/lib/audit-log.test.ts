import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildAuditLogData, sanitizeAuditMetadata } from './audit-log';

describe('audit log helpers', () => {
  it('redacts sensitive metadata before writing audit logs', () => {
    const metadata = sanitizeAuditMetadata({
      elderId: 'elder-1',
      password: 'secret',
      token: 'line-token',
      phone: '0912345678',
      nested: {
        authSecret: 'hidden',
        filename: 'report.xls',
      },
    });

    assert.deepEqual(metadata, {
      elderId: 'elder-1',
      password: '[REDACTED]',
      token: '[REDACTED]',
      phone: '[REDACTED]',
      nested: {
        authSecret: '[REDACTED]',
        filename: 'report.xls',
      },
    });
  });

  it('builds audit log data with user, request, target and sanitized metadata', () => {
    const data = buildAuditLogData({
      action: 'file.download',
      siteId: 'sanxing',
      targetType: 'serviceApplicationPdf',
      targetId: 'elder-1',
      user: { id: 'user-1', name: 'admin', role: 'superAdmin', siteId: 'sanxing' },
      ipAddress: '203.0.113.10',
      userAgent: 'Mozilla/5.0',
      metadata: { filename: '申請表.pdf', lineUserId: 'U123' },
    });

    assert.equal(data.action, 'file.download');
    assert.equal(data.siteId, 'sanxing');
    assert.equal(data.userId, 'user-1');
    assert.equal(data.userName, 'admin');
    assert.equal(data.userRole, 'superAdmin');
    assert.equal(data.targetType, 'serviceApplicationPdf');
    assert.equal(data.targetId, 'elder-1');
    assert.deepEqual(data.metadata, { filename: '申請表.pdf', lineUserId: '[REDACTED]' });
  });
});
