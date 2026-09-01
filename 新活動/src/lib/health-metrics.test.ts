import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateBmi, normalizeHealthHistoryElderId } from './health-metrics';

describe('calculateBmi', () => {
  it('calculates BMI from kilograms and centimetres to one decimal place', () => {
    assert.equal(calculateBmi(70, 170), 24.2);
  });

  it('returns null when either measurement is absent or invalid', () => {
    assert.equal(calculateBmi(null, 170), null);
    assert.equal(calculateBmi(70, 0), null);
    assert.equal(calculateBmi(70, -170), null);
    assert.equal(calculateBmi(Number.NaN, 170), null);
    assert.equal(calculateBmi(Number.POSITIVE_INFINITY, 170), null);
  });
});

describe('normalizeHealthHistoryElderId', () => {
  it('only keeps canonical UUID health history filters', () => {
    assert.equal(
      normalizeHealthHistoryElderId('4dcf4c21-574c-4d20-8dfb-5fe709542fce'),
      '4dcf4c21-574c-4d20-8dfb-5fe709542fce'
    );
    assert.equal(normalizeHealthHistoryElderId('not-an-elder-id'), undefined);
  });
});
