import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getCurrentWeekInput, getMonthRange, getQuarterRange, todayTW, todayTWDate } from './utils';

// 這些結果必須與主機時區無關：TZ=UTC 與 TZ=Asia/Taipei 都要通過。
describe('Taipei business dates', () => {
  it('keeps the Taipei date on a month-end evening', () => {
    // 台北 11/30 18:00 = UTC 11/30 10:00
    assert.equal(todayTW(new Date('2026-11-30T10:00:00Z')), '2026-11-30');
  });

  it('rolls over at Taipei midnight, not UTC midnight', () => {
    // 台北 12/01 07:00 = UTC 11/30 23:00
    assert.equal(todayTW(new Date('2026-11-30T23:00:00Z')), '2026-12-01');
    assert.equal(todayTWDate(new Date('2026-11-30T23:00:00Z')).toISOString(), '2026-12-01T00:00:00.000Z');
  });

  it('builds month and quarter ranges on UTC midnight', () => {
    assert.equal(getMonthRange('2026-11').start.toISOString(), '2026-11-01T00:00:00.000Z');
    assert.equal(getMonthRange('2026-11').end.toISOString(), '2026-12-01T00:00:00.000Z');
    assert.equal(getQuarterRange(2026, 4).start.toISOString(), '2026-10-01T00:00:00.000Z');
    assert.equal(getQuarterRange(2026, 4).end.toISOString(), '2027-01-01T00:00:00.000Z');
  });

  it('derives the ISO week from the date part only', () => {
    assert.equal(getCurrentWeekInput(new Date('2026-05-04T00:00:00Z')), '2026-W19');
  });
});
