import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  archiveServicePeriod,
  namesMissingIntakeDate,
  pastServicePeriods,
  rosterRowBetween,
  serviceCoverage,
  wasServedBetween,
} from './elder-closure';

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const closedInAugust = { name: '甲', intakeDate: day('2026-01-05'), closureDate: day('2026-08-10'), createdAt: day('2026-01-05'), serviceHistory: null };
const joinedInSeptember = { name: '乙', intakeDate: day('2026-09-01'), closureDate: null, createdAt: day('2026-09-01'), serviceHistory: null };

describe('elder service period', () => {
  it('uses intake and closure dates, not the current status', () => {
    assert.equal(wasServedBetween(closedInAugust, '2026-06-01', '2026-06-31'), true);
    assert.equal(wasServedBetween(joinedInSeptember, '2026-06-01', '2026-06-31'), false);
    assert.equal(wasServedBetween(closedInAugust, '2026-11-01', '2026-11-31'), false);
    assert.equal(wasServedBetween(joinedInSeptember, '2026-11-01', '2026-11-31'), true);
  });

  it('includes the closure day and the intake day', () => {
    assert.equal(wasServedBetween(closedInAugust, '2026-08-10', '2026-12-31'), true);
    assert.equal(wasServedBetween(closedInAugust, '2026-08-11', '2026-12-31'), false);
    assert.equal(wasServedBetween(joinedInSeptember, '2026-01-01', '2026-09-01'), true);
  });

  it('falls back to the Taiwan creation date and reports who needs an intake date', () => {
    const noIntake = { name: '丙', intakeDate: null, closureDate: null, createdAt: new Date('2026-06-30T20:00:00.000Z'), serviceHistory: null };
    assert.equal(wasServedBetween(noIntake, '2026-06-01', '2026-06-31'), false);
    assert.equal(wasServedBetween(noIntake, '2026-07-01', '2026-07-31'), true);
    assert.deepEqual(namesMissingIntakeDate([noIntake, closedInAugust], '2026-06-01'), ['丙']);
  });

  it('keeps coverage on one roster so later closures cannot push it past 100%', () => {
    const stillActive = { id: 'a', ...joinedInSeptember, intakeDate: day('2026-01-05') };
    const closed = { id: 'b', ...closedInAugust };
    const later = { id: 'c', ...joinedInSeptember };
    const q2 = (ids: string[]) => serviceCoverage([stillActive, closed, later], '2026-04-01', '2026-06-30', new Set(ids));
    assert.deepEqual(q2(['a', 'b']), { rosterCount: 2, rate: 100 });
    assert.deepEqual(q2(['a']), { rosterCount: 2, rate: 50 });
    // 期內有出席但收案日期較晚（收案日期晚於實際參加）：仍列入名單。
    assert.deepEqual(q2(['a', 'b', 'c']), { rosterCount: 3, rate: 100 });
    // 不在名單的 id（例如已刪除的長者）不計入分子。
    assert.deepEqual(q2(['a', 'deleted']), { rosterCount: 2, rate: 50 });
  });
});

describe('service history after a return', () => {
  const closed = {
    name: '丁', intakeDate: day('2026-01-01'), closureDate: day('2026-01-31'), closureReason: '搬家', closureNotes: null,
    createdAt: day('2026-01-01'), serviceHistory: null, isActive: false,
  };
  const reopen = (before: typeof closed | Record<string, unknown>, intakeDate: Date, closureDate: Date | null = null) => {
    const current = before as typeof closed;
    const serviceHistory = archiveServicePeriod(current, { intakeDate, closureDate }) ?? current.serviceHistory;
    return { ...current, intakeDate, closureDate, closureReason: null, isActive: !closureDate, serviceHistory };
  };

  it('keeps the earlier period for past months and leaves the gap empty', () => {
    const returned = reopen(closed, day('2026-04-01'));
    assert.equal(wasServedBetween(returned, '2026-01-01', '2026-01-31'), true);
    assert.equal(wasServedBetween(returned, '2026-02-01', '2026-03-31'), false);
    assert.equal(wasServedBetween(returned, '2026-04-01', '2026-04-30'), true);
  });

  it('archives when a new intake date follows the closure even if closed again at once', () => {
    const reclosed = reopen(closed, day('2026-04-01'), day('2026-05-31'));
    assert.equal(wasServedBetween(reclosed, '2026-01-01', '2026-01-31'), true);
    assert.equal(wasServedBetween(reclosed, '2026-03-01', '2026-03-31'), false);
    assert.equal(wasServedBetween(reclosed, '2026-06-01', '2026-06-30'), false);
  });

  it('treats clearing a closure without a later intake date as undoing a mistake', () => {
    const undone = reopen(closed, day('2026-01-01'));
    assert.equal(wasServedBetween(undone, '2026-03-01', '2026-03-31'), true);
    assert.deepEqual(pastServicePeriods(undone), []);
    assert.equal(rosterRowBetween(undone, 'closed', '2026-01-01', '2026-12-31'), null);
    // 之後才補上返案日期：原紀錄還在，期間重新分開。
    const dated = { ...undone, intakeDate: day('2026-04-01') };
    assert.equal(wasServedBetween(dated, '2026-02-01', '2026-02-28'), false);
    assert.equal(pastServicePeriods(dated).length, 1);
  });

  it('does not list an undone closure for a backfilled elder who has no intake date', () => {
    const backfilled = { ...closed, intakeDate: null, createdAt: day('2026-04-01') };
    const serviceHistory = archiveServicePeriod(backfilled, { intakeDate: null, closureDate: null });
    const undone = { ...backfilled, closureDate: null, closureReason: null, isActive: true, serviceHistory };
    assert.equal(rosterRowBetween(undone, 'closed', '2026-01-01', '2026-12-31'), null);
    assert.equal(pastServicePeriods({ ...undone, intakeDate: day('2026-04-01') }).length, 1);
  });

  it('keeps only the corrected closure for the same intake', () => {
    const corrected = reopen(reopen(closed, day('2026-01-01')), day('2026-01-01'), day('2026-02-28'));
    const returned = reopen(corrected, day('2026-04-01'));
    assert.deepEqual(pastServicePeriods(returned).map((p) => p.closureDate), ['2026-02-28']);
  });

  it('does not archive edits that keep the case closed', () => {
    assert.equal(archiveServicePeriod(closed, { intakeDate: closed.intakeDate, closureDate: day('2026-02-15') }), undefined);
  });

  it('lists the earlier period in the yearly rosters, one row per elder', () => {
    const returned = reopen(closed, day('2027-03-01'));
    const row = rosterRowBetween(returned, 'closed', '2026-01-01', '2026-12-31')!;
    assert.equal(row.closureDate!.toISOString().slice(0, 10), '2026-01-31');
    assert.equal(row.closureReason, '搬家');
    assert.equal(row.isActive, false);
    assert.equal(rosterRowBetween(returned, 'all', '2027-01-01', '2027-12-31'), returned);
    assert.equal(rosterRowBetween(returned, 'closed', '2027-01-01', '2027-12-31'), null);
  });
});
