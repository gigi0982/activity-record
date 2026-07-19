import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MONTHLY_LOCK_CATEGORY,
  buildMonthlyLockMarker,
  buildMonthlyLockTitle,
  canManageMonthlyLocks,
  dateToMonthKey,
  formatMonthlyLockScopeLabel,
  isDateInLockedMonth,
  parseMonthlyLockDescription,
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
