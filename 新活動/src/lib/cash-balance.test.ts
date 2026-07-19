import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateCashFlowBalance,
  calculateClosingCashBalance,
  getPreviousMonthKey,
  summarizeCashBalance,
} from './cash-balance';

describe('cash balance carryover', () => {
  it('rolls the prior month balance into the current month', () => {
    const openingBalance = calculateCashFlowBalance([
      { type: 'income', amount: 1200 },
      { type: 'expense', amount: 300 },
    ]);

    const closingBalance = calculateClosingCashBalance(openingBalance, [
      { type: 'income', amount: 500 },
      { type: 'expense', amount: 200 },
    ]);

    assert.equal(openingBalance, 900);
    assert.equal(closingBalance, 1200);
  });

  it('moves month keys back one month', () => {
    assert.equal(getPreviousMonthKey('2026-01'), '2025-12');
    assert.equal(getPreviousMonthKey('2026-07'), '2026-06');
  });

  it('summarizes income and expense totals', () => {
    assert.deepEqual(
      summarizeCashBalance(500, [
        { type: 'income', amount: 200 },
        { type: 'expense', amount: 50 },
      ]),
      {
        openingBalance: 500,
        incomeTotal: 200,
        expenseTotal: 50,
        closingBalance: 650,
      }
    );
  });
});
