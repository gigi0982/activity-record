import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ADMIN_INCOME_CATEGORIES,
  canAccessIncomeCategory,
  getVisibleIncomeCategories,
} from './expense-visibility';

describe('income category permissions', () => {
  it('lets superAdmin and financeAdmin record subsidy income', () => {
    for (const role of ['superAdmin', 'financeAdmin'] as const) {
      assert.equal(canAccessIncomeCategory(role, '長照補助'), true, role);
      assert.equal(canAccessIncomeCategory(role, '社會局'), true, role);
      assert.equal(canAccessIncomeCategory(role, '自籌款'), true, role);
      assert.equal(canAccessIncomeCategory(role, '家屬繳費'), true, role);
    }
  });

  it('limits siteAdmin to on-site collections, not organisation-level subsidies', () => {
    assert.equal(canAccessIncomeCategory('siteAdmin', '家屬繳費'), true);
    assert.equal(canAccessIncomeCategory('siteAdmin', '其他收入'), true);
    assert.equal(canAccessIncomeCategory('siteAdmin', '零用金'), true);
    for (const category of ADMIN_INCOME_CATEGORIES) {
      assert.equal(canAccessIncomeCategory('siteAdmin', category), false, category);
    }
  });

  it('limits staff to petty cash only', () => {
    assert.deepEqual(getVisibleIncomeCategories('staff'), ['零用金']);
    assert.equal(canAccessIncomeCategory('staff', '家屬繳費'), false);
  });

  it('rejects categories that are not on any list', () => {
    assert.equal(canAccessIncomeCategory('superAdmin', '不存在的分類'), false);
    assert.equal(canAccessIncomeCategory('siteAdmin', ''), false);
  });
});
