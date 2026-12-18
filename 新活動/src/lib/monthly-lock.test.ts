import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MONTHLY_LOCK_CATEGORY,
  buildMonthlyLockDescription,
  buildMonthlyLockMarker,
  buildMonthlyLockTitle,
  canManageMonthlyLocks,
  dateToMonthKey,
  formatMonthlyLockScopeLabel,
  isDateInLockedMonth,
  parseMonthlyLockDescription,
  stripMonthlyBillingBasis,
  validateMonthKey,
} from './monthly-lock';

describe('monthly-lock helpers', () => {
  it('validates month keys and converts dates to month keys', () => {
    assert.equal(validateMonthKey('2026-04'), '2026-04');
    assert.equal(dateToMonthKey(new Date('2026-04-30T00:00:00.000Z')), '2026-04');
    assert.throws(() => validateMonthKey('2026-4'), /月份格式錯誤/);
    assert.throws(() => validateMonthKey('2026-13'), /月份格式錯誤/);
  });

  it('builds stable lock markers and detects locked months', () => {
    const marker = buildMonthlyLockMarker('daycare', '2026-04');
    assert.equal(marker, '[monthlyLock:daycare:2026-04]');
    assert.equal(buildMonthlyLockTitle('2026-04'), '月結鎖定｜2026-04');
    assert.equal(isDateInLockedMonth(new Date('2026-04-01T00:00:00.000Z'), '2026-04'), true);
    assert.equal(isDateInLockedMonth(new Date('2026-05-01T00:00:00.000Z'), '2026-04'), false);
  });

  it('parses lock description metadata for UI display', () => {
    const parsed = parseMonthlyLockDescription([
      buildMonthlyLockMarker('daycare', '2026-04'),
      '鎖定月份：2026-04',
      '鎖定範圍：activities,finance,driverTrips,quickRegistration',
      '鎖定人：王小明',
      '備註：月報已送出',
    ].join('\n'));

    assert.deepEqual(parsed, {
      siteId: 'daycare',
      month: '2026-04',
      scopes: ['activities', 'finance', 'driverTrips', 'quickRegistration'],
      lockedBy: '王小明',
      note: '月報已送出',
    });
  });

  it('keeps the billing basis through build and parse, and hides it from display text', () => {
    const description = buildMonthlyLockDescription({
      siteId: 'daycare',
      month: '2026-10',
      scopes: ['finance'],
      lockedBy: '王小明',
      note: '第一行\n計費依據：{}',
      billingBasis: { 'elder-1': { quota: 115, welfareStatus: 'general' } },
    });

    // 備註裡的換行不能偽造出另一條計費依據
    assert.deepEqual(parseMonthlyLockDescription(description)?.billingBasis, {
      'elder-1': { quota: 115, welfareStatus: 'general' },
    });
    assert.equal(stripMonthlyBillingBasis(description).includes('"elder-1"'), false);
    // 舊格式（沒有計費依據）仍可解析
    assert.equal(parseMonthlyLockDescription(stripMonthlyBillingBasis(description))?.billingBasis, undefined);
  });

  it('formats scope labels and checks lock manager roles', () => {
    assert.equal(formatMonthlyLockScopeLabel('activities'), '活動紀錄');
    assert.equal(formatMonthlyLockScopeLabel('unknown'), 'unknown');
    assert.equal(canManageMonthlyLocks('superAdmin'), true);
    assert.equal(canManageMonthlyLocks('financeAdmin'), true);
    assert.equal(canManageMonthlyLocks('siteAdmin'), true);
    assert.equal(canManageMonthlyLocks('staff'), false);
  });

  it('uses a dedicated tracking category for monthly locks', () => {
    assert.equal(MONTHLY_LOCK_CATEGORY, '月結鎖定');
  });
});
