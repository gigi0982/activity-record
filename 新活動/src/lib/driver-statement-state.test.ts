import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canRespondFrom,
  classifyLinePushError,
  driverSendNote,
  driverStatementFingerprint,
  getDriverSendState,
  stripDriverSendMarker,
} from './driver-statement-state';
import { LineConfigurationError, LinePushError } from './line';

describe('driver statement send state', () => {
  it('separates a definite rejection from an unknown outcome', () => {
    assert.equal(classifyLinePushError(new LinePushError(400, 'bad user')), 'failed');
    assert.equal(classifyLinePushError(new LinePushError(429, 'quota')), 'failed');
    assert.equal(classifyLinePushError(new LineConfigurationError('driver')), 'failed');
    assert.equal(classifyLinePushError(new LinePushError(500, 'oops')), 'unknown');
    assert.equal(classifyLinePushError(new DOMException('timed out', 'TimeoutError')), 'unknown');
  });

  it('reads the send state from the note until the driver replies', () => {
    const failed = { status: 'sent', responseNote: driverSendNote('failed', 'LINE push failed: 400') };

    assert.equal(getDriverSendState(failed), 'failed');
    assert.equal(stripDriverSendMarker(failed.responseNote), 'LINE push failed: 400');
    assert.equal(getDriverSendState({ status: 'sent', responseNote: null }), 'accepted');
    assert.equal(getDriverSendState({ ...failed, status: 'confirmed' }), 'accepted');
  });

  it('never moves a confirmed salary back to an earlier reply', () => {
    assert.equal(canRespondFrom('confirmed', 'ack'), false);
    assert.equal(canRespondFrom('confirmed', 'issue'), false);
    assert.equal(canRespondFrom('confirmed', 'confirm'), false);
    assert.equal(canRespondFrom('acknowledged', 'ack'), false);
    assert.equal(canRespondFrom('sent', 'ack'), true);
    assert.equal(canRespondFrom('issue', 'confirm'), true);
  });
});

describe('driver statement fingerprint', () => {
  const day = (date: string, fee: number, tripCount: number) => ({ date, fee, tripCount });
  const base = {
    totalFee: 90,
    days: [day('2026-11-09', 90, 1), day('2026-11-10', 0, 0)],
    details: [{ id: 'trip-1', fee: 90 }],
  };

  it('treats the same content as the same statement, whatever the order of trips', () => {
    const twoTrips = { ...base, totalFee: 180, details: [{ id: 'trip-2', fee: 90 }, { id: 'trip-1', fee: 90 }] };
    const reordered = { ...twoTrips, details: [...twoTrips.details].reverse() };
    assert.equal(driverStatementFingerprint(twoTrips), driverStatementFingerprint(reordered));
  });

  it('reads Decimal-like strings from the database as the same numbers', () => {
    const fromDb = { ...base, totalFee: '90.00' as unknown as number, details: [{ id: 'trip-1', fee: '90' as unknown as number }] };
    assert.equal(driverStatementFingerprint(fromDb), driverStatementFingerprint(base));
  });

  it('keeps a statement stored before weekends were included valid while the weekend has no trips', () => {
    const withEmptyWeekend = { ...base, days: [day('2026-11-07', 0, 0), day('2026-11-08', 0, 0), ...base.days] };
    assert.equal(driverStatementFingerprint(base), driverStatementFingerprint(withEmptyWeekend));
  });

  it('changes when a trip is added, so the 90-dollar statement is stale against a 180 week', () => {
    const afterAdd = {
      totalFee: 180,
      days: [day('2026-11-09', 180, 2), day('2026-11-10', 0, 0)],
      details: [{ id: 'trip-1', fee: 90 }, { id: 'trip-2', fee: 90 }],
    };
    assert.notEqual(driverStatementFingerprint(base), driverStatementFingerprint(afterAdd));
  });

  it('changes when a trip is removed or its fee changes', () => {
    assert.notEqual(driverStatementFingerprint(base), driverStatementFingerprint({ ...base, totalFee: 0, details: [] }));
    assert.notEqual(driverStatementFingerprint(base), driverStatementFingerprint({ ...base, details: [{ id: 'trip-1', fee: 100 }] }));
  });

  it('changes when the daily guarantee changes the total but not the trips', () => {
    assert.notEqual(driverStatementFingerprint(base), driverStatementFingerprint({ ...base, totalFee: 400, days: [day('2026-11-09', 400, 1), day('2026-11-10', 0, 0)] }));
  });
});
