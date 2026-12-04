import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateCashFlowBalance,
  calculateClosingCashBalance,
  matchesCashSnapshot,
  summarizeCashBalance,
  summarizeCashMonth,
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

  it('carries backdated entries forward even after the prior month was saved', () => {
    const records: Array<{ type: 'income' | 'expense'; amount: number; date: Date }> = [
      { type: 'income', amount: 1000, date: new Date('2026-11-01') },
    ];
    const savedNovember = summarizeCashMonth(records, '2026-11');
    records.push(
      { type: 'expense', amount: 200, date: new Date('2026-11-30') },
      { type: 'expense', amount: 100, date: new Date('2026-12-01') }
    );

    assert.deepEqual(summarizeCashMonth(records, '2026-12'), {
      openingBalance: 800,
      incomeTotal: 0,
      expenseTotal: 100,
      closingBalance: 700,
    });
    assert.equal(matchesCashSnapshot(savedNovember, summarizeCashMonth(records, '2026-11')), false);
  });

  it('matches a stored snapshot despite floating point sums', () => {
    const live = summarizeCashBalance(0.1, [{ type: 'income', amount: 0.2 }]);
    assert.equal(
      matchesCashSnapshot({ openingBalance: '0.10', incomeTotal: '0.20', expenseTotal: '0', closingBalance: '0.30' }, live),
      true
    );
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
