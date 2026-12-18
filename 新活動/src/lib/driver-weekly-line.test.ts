import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDriverWeeklySummary,
  calculateDriverDailyFee,
  driverPayWeekStart,
  driverPeriodLabel,
  getDriverSalaryRates,
} from './driver-weekly-line';

const trips = (count: number) => Array.from({ length: count }, () => ({ fee: 90 }));

describe('driver daily salary (週薪單與帳務共用)', () => {
  const rates = getDriverSalaryRates({ driverFee: 90, driverMinDaily: 1800 });

  it('applies the daily minimum once: 0, 1 and 25 trips → 0, 1800, 2250', () => {
    assert.deepEqual([0, 1, 25].map((count) => calculateDriverDailyFee(trips(count), rates).fee), [0, 1800, 2250]);
  });

  it('only enables the minimum when both rates are set', () => {
    assert.equal(getDriverSalaryRates({ driverFee: 90, driverMinDaily: 0 }), undefined);
    assert.equal(getDriverSalaryRates({ driverMinDaily: 1800 }), undefined);
    assert.equal(getDriverSalaryRates(null), undefined);
    assert.equal(calculateDriverDailyFee(trips(1), undefined).fee, 90);
  });

  it('gives the weekly statement and the expense the same number for the same day', () => {
    const day = new Date('2026-12-02T00:00:00Z');
    const weekly = buildDriverWeeklySummary(
      new Date('2026-11-30T00:00:00Z'),
      [{ date: day, fee: 90, direction: 'pickup', notes: null, elderId: null } as never],
      rates
    );

    assert.equal(weekly.days.find((d) => d.date === '2026-12-02')?.fee, calculateDriverDailyFee(trips(1), rates).fee);
  });
});

describe('driver pay week (上週六～本週五)', () => {
  const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
  const monday = day('2026-12-07');
  const iso = (date: Date) => date.toISOString().slice(0, 10);

  it('puts a weekend into the following week and keeps Monday to Friday in their own', () => {
    assert.deepEqual(
      ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-11', '2026-12-12'].map((d) => iso(driverPayWeekStart(day(d)))),
      ['2026-11-30', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-14']
    );
  });

  it('pays the weekend trips on the following Friday statement', () => {
    const trip = (date: string) => ({ id: date, date: day(date), fee: 90, direction: 'pickup', notes: null }) as never;
    const summary = buildDriverWeeklySummary(monday, [trip('2026-12-05'), trip('2026-12-06'), trip('2026-12-11')]);
    assert.equal(summary.totalFee, 270);
    assert.deepEqual(summary.days.map((d) => d.weekdayLabel), ['週六', '週日', '週一', '週二', '週三', '週四', '週五']);
    assert.deepEqual(summary.details.map((d) => d.weekdayLabel), ['週六', '週日', '週五']);
  });

  it('labels new periods from Saturday and statements stored before the change from Monday', () => {
    const friday = day('2026-12-11');
    assert.equal(driverPeriodLabel(monday, friday), '2026-12-05 ～ 2026-12-11');
    assert.equal(driverPeriodLabel(monday, friday, [{ date: '2026-12-07' }]), '2026-12-07 ～ 2026-12-11');
    assert.equal(driverPeriodLabel(monday, friday, []), '2026-12-07 ～ 2026-12-11');
  });
});
