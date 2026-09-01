import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildQuickMealSourceLabels,
  buildReconciliationMealSourceLabels,
  isMealVendorKind,
  toMealSourceLabelMap,
} from './meal-vendors';

describe('meal vendor labels', () => {
  it('isMealVendorKind narrows to elder/caregiver only', () => {
    assert.equal(isMealVendorKind('elder'), true);
    assert.equal(isMealVendorKind('caregiver'), true);
    assert.equal(isMealVendorKind('vendorA'), false);
    assert.equal(isMealVendorKind(''), false);
  });

  it('toMealSourceLabelMap maps vendor id to name', () => {
    assert.deepEqual(
      toMealSourceLabelMap([
        { id: 'v1', name: '禾豐便當' },
        { id: 'v2', name: '幸福便當' },
      ]),
      { v1: '禾豐便當', v2: '幸福便當' }
    );
  });

  it('buildQuickMealSourceLabels includes active vendors plus fixed selfPurchase/other', () => {
    const labels = buildQuickMealSourceLabels([{ id: 'v1', name: '禾豐便當' }]);
    assert.equal(labels.v1, '禾豐便當');
    assert.equal(labels.selfPurchase, '據點自購');
    assert.equal(labels.other, '其他');
    assert.equal(labels.vendorA, undefined);
  });

  it('buildReconciliationMealSourceLabels keeps legacy vendorA/vendorB alongside new vendor ids', () => {
    const labels = buildReconciliationMealSourceLabels([{ id: 'v1', name: '禾豐便當' }], 'luodong');
    assert.equal(labels.vendorA, '慈心便當');
    assert.equal(labels.vendorB, '庭香便當');
    assert.equal(labels.v1, '禾豐便當');
  });
});
