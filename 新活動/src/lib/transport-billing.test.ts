import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BD03_TRANSPORT_UNIT_FEE,
  calculateBd03FullFareAmount,
  calculateBd03FullFareTripCount,
  calculateBd03QuotaUsage,
  calculateBd03RemainingQuota,
  calculateBd03UsableQuota,
  calculateTransportChargeForTrip,
  calculateTransportChargeTotal,
  calculateTransportCopay,
  buildTransportChargeLine,
  getBd03SubsidizedTripLimit,
  recalcLaterTransportCharges,
  isBd03OverQuota,
} from './transport-billing';

describe('transport billing copay', () => {
  it('floors the general copay amount', () => {
    assert.equal(calculateTransportCopay('general', BD03_TRANSPORT_UNIT_FEE), 18);
  });

  it('floors the mid-low copay amount to 5 dollars', () => {
    assert.equal(calculateTransportCopay('mid_low', BD03_TRANSPORT_UNIT_FEE), 5);
  });

  it('keeps low-income copay at zero', () => {
    assert.equal(calculateTransportCopay('low_income', BD03_TRANSPORT_UNIT_FEE), 0);
  });
});

describe('BD03 quota transport charges', () => {
  it('counts only full 115-dollar trips as subsidized quota trips', () => {
    assert.equal(getBd03SubsidizedTripLimit(4638, BD03_TRANSPORT_UNIT_FEE), 40);
    assert.equal(calculateBd03UsableQuota(4638, BD03_TRANSPORT_UNIT_FEE), 4600);
  });

  it('charges full fare once the next trip is not fully covered by quota', () => {
    assert.equal(calculateTransportChargeForTrip('general', 4638, 39, BD03_TRANSPORT_UNIT_FEE), 18);
    assert.equal(calculateTransportChargeForTrip('general', 4638, 40, BD03_TRANSPORT_UNIT_FEE), 115);
  });

  it('calculates mixed monthly charges across the quota boundary', () => {
    assert.equal(calculateTransportChargeTotal('general', 4638, 41, 0, BD03_TRANSPORT_UNIT_FEE), 835);
  });

  it('reports full-fare trips and amount after quota is exhausted', () => {
    assert.equal(calculateBd03FullFareTripCount(2990, 40, BD03_TRANSPORT_UNIT_FEE), 14);
    assert.equal(calculateBd03FullFareAmount(2990, 40, BD03_TRANSPORT_UNIT_FEE), 1610);
    assert.equal(calculateBd03FullFareTripCount(4638, 40, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(calculateBd03FullFareAmount(4638, 41, BD03_TRANSPORT_UNIT_FEE), 115);
  });

  it('does not report unusable quota remainders as remaining balance', () => {
    assert.equal(calculateBd03QuotaUsage(4638, 40, BD03_TRANSPORT_UNIT_FEE), 4600);
    assert.equal(calculateBd03RemainingQuota(4638, 40, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(isBd03OverQuota(4638, 40, BD03_TRANSPORT_UNIT_FEE), false);
    assert.equal(isBd03OverQuota(4638, 41, BD03_TRANSPORT_UNIT_FEE), true);
  });

  it('caps quota usage at the usable quota when trips exceed the limit', () => {
    assert.equal(calculateBd03QuotaUsage(2990, 40, BD03_TRANSPORT_UNIT_FEE), 2990);
    assert.equal(calculateBd03RemainingQuota(2990, 40, BD03_TRANSPORT_UNIT_FEE), 0);
  });

  it('treats missing BD03 quota as fully subsidized by welfare status', () => {
    assert.equal(calculateTransportChargeForTrip('general', null, 0, BD03_TRANSPORT_UNIT_FEE), 18);
    assert.equal(calculateTransportChargeTotal('general', null, 3, 0, BD03_TRANSPORT_UNIT_FEE), 54);
    assert.equal(calculateTransportChargeTotal('mid_low', null, 3, 0, BD03_TRANSPORT_UNIT_FEE), 15);
    assert.equal(calculateTransportChargeTotal('low_income', null, 3, 0, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(calculateBd03FullFareTripCount(null, 3, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(calculateBd03FullFareAmount(null, 3, BD03_TRANSPORT_UNIT_FEE), 0);
    assert.equal(isBd03OverQuota(null, 3, BD03_TRANSPORT_UNIT_FEE), false);
  });
});

describe('補登較早車趟後重排後續自付額', () => {
  // 一般戶、11 月額度 115 元＝只有第 1 趟有補助（自付 18），之後收全額 115
  const base = { elderName: '甲', welfareStatus: 'general', quota: 115, markerFor: (d: string) => `[quick:e:${d}]` };
  const amounts = (rows: { amount: number }[]) => rows.map((row) => row.amount);

  it('先登 11/3 再補 11/2：兩天合計仍是 133，11/3 變成全額', () => {
    // 補登 11/2 後，11/2 之前 0 趟；後續只有 11/3 一趟
    const later = recalcLaterTransportCharges({ ...base, tripsBefore: 1, trips: [{ date: '2026-11-03', direction: 'pickup' }] });
    const first = buildTransportChargeLine({ dateText: '2026-11-02', elderName: '甲', direction: 'pickup', marker: 'm', welfareStatus: 'general', quota: 115, previousTripCount: 0 });

    assert.equal(first.amount, 18);
    assert.deepEqual(amounts(later), [115]);
    assert.equal(first.amount + later[0].amount, 133);
  });

  it('取消 11/2 後，11/3 回到 18 元', () => {
    const later = recalcLaterTransportCharges({ ...base, tripsBefore: 0, trips: [{ date: '2026-11-03', direction: 'pickup' }] });
    assert.deepEqual(amounts(later), [18]);
  });

  it('同日去程排在回程前，並依日期重新排序', () => {
    const later = recalcLaterTransportCharges({
      ...base,
      tripsBefore: 0,
      trips: [
        { date: '2026-11-04', direction: 'dropoff' },
        { date: '2026-11-04', direction: 'pickup' },
        { date: '2026-11-03', direction: 'pickup' },
      ],
    });
    assert.deepEqual(later.map((row) => `${row.date}:${row.direction}`), ['2026-11-03:pickup', '2026-11-04:pickup', '2026-11-04:dropoff']);
    assert.deepEqual(amounts(later), [18, 115, 115]);
  });

  it('說明文字格式與原本快速登記相同', () => {
    const line = buildTransportChargeLine({ dateText: '2026-11-02', elderName: '甲', direction: 'dropoff', marker: '[m]', welfareStatus: 'general', quota: null, previousTripCount: 0 });
    assert.equal(line.description, '2026-11-02 甲 回程交通自付額：BD03 $115 × 一般戶 16% = $18；本月已扣 $0，BD03額度未設定 [m]');
  });
});
