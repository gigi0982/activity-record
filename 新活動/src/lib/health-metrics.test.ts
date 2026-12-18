import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateBmi, hasHealthMeasurement, mergeDuplicateHealthValues, mergeHealthValues, normalizeHealthHistoryElderId, toHealthValues } from './health-metrics';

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

describe('hasHealthMeasurement', () => {
  const empty = { systolic: null, diastolic: null, pulse: null, temperature: null, weight: null, height: null, notes: null };

  it('rejects a blank form and accepts any single measurement or note', () => {
    assert.equal(hasHealthMeasurement(empty), false);
    assert.equal(hasHealthMeasurement({ ...empty, pulse: 0 }), true);
    assert.equal(hasHealthMeasurement({ ...empty, temperature: 36.5 }), true);
    assert.equal(hasHealthMeasurement({ ...empty, notes: '拒量' }), true);
  });
});

describe('mergeHealthValues', () => {
  const base = toHealthValues({});
  const current = toHealthValues({ systolic: 150, temperature: '36.5', notes: '同事備註' });

  it('keeps a colleague\'s values for fields left untouched on a stale screen', () => {
    const { values, conflicts } = mergeHealthValues(base, toHealthValues({ weight: '60' }), current);
    assert.deepEqual(conflicts, []);
    assert.equal(values.weight, 60);
    assert.equal(values.systolic, 150);
    assert.equal(values.notes, '同事備註');
  });

  it('reports a conflict when both changed the same field, and allows clearing an unchanged one', () => {
    assert.deepEqual(mergeHealthValues(base, toHealthValues({ systolic: '120' }), current).conflicts, ['收縮壓']);
    const cleared = mergeHealthValues(current, { ...current, notes: null }, current);
    assert.deepEqual(cleared.conflicts, []);
    assert.equal(cleared.values.notes, null);
  });
});

describe('mergeDuplicateHealthValues', () => {
  const shown = toHealthValues({ systolic: 128, diastolic: 78 });

  it('fills measurements the form never showed and marks that row safe to delete', () => {
    const { values, covered } = mergeDuplicateHealthValues(shown, { ...shown, pulse: 72 }, [toHealthValues({ temperature: 36.8 })]);
    assert.deepEqual(values, toHealthValues({ systolic: 128, diastolic: 78, pulse: 72, temperature: 36.8 }));
    assert.deepEqual(covered, [true]);
  });

  it('keeps a row whose reading differs', () => {
    const { values, covered } = mergeDuplicateHealthValues(shown, shown, [toHealthValues({ systolic: 150, diastolic: 95 })]);
    assert.equal(values.systolic, 128);
    assert.deepEqual(covered, [false]);
  });

  it('does not restore a value the user just cleared', () => {
    const before = toHealthValues({ temperature: 38, pulse: 70 });
    const { values, covered } = mergeDuplicateHealthValues(before, { ...before, temperature: null }, [toHealthValues({ temperature: 38 })]);
    assert.equal(values.temperature, null);
    assert.deepEqual(covered, [false]);
  });
});
