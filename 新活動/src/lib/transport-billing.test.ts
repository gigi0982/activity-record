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
  getBd03SubsidizedTripLimit,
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
