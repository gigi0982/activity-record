import { getMonthRange } from './utils';

export type CashFlowRecord = {
  type: 'income' | 'expense';
  amount: unknown;
};

export type CashBalanceSnapshot = {
  openingBalance: number;
  incomeTotal: number;
  expenseTotal: number;
  closingBalance: number;
};

export function calculateCashFlowBalance(records: CashFlowRecord[]) {
  return records.reduce(
    (sum, record) => sum + (record.type === 'income' ? 1 : -1) * Number(record.amount || 0),
    0
  );
}

export function calculateClosingCashBalance(openingBalance: number, records: CashFlowRecord[]) {
  return openingBalance + calculateCashFlowBalance(records);
}

export function summarizeCashBalance(openingBalance: number, records: CashFlowRecord[]): CashBalanceSnapshot {
  const incomeTotal = records.filter((record) => record.type === 'income').reduce((sum, record) => sum + Number(record.amount || 0), 0);
  const expenseTotal = records.filter((record) => record.type === 'expense').reduce((sum, record) => sum + Number(record.amount || 0), 0);

  return {
    openingBalance,
    incomeTotal,
    expenseTotal,
    closingBalance: openingBalance + incomeTotal - expenseTotal,
  };
}

/**
 * 某月的零用金結轉。上月結轉一律由該月以前的全部明細加總，畫面、儲存與快照核對共用這一個來源；
 * 不可沿用已存快照的結餘，補登舊帳後它就失真了。
 */
export function summarizeCashMonth(records: Array<CashFlowRecord & { date: Date }>, month: string) {
  const { start, end } = getMonthRange(month);
  return summarizeCashBalance(
    calculateCashFlowBalance(records.filter((record) => record.date < start)),
    records.filter((record) => record.date >= start && record.date < end)
  );
}

/** 已存快照是否仍與明細一致（以分為單位比較，避開浮點誤差）。 */
export function matchesCashSnapshot(snapshot: Record<keyof CashBalanceSnapshot, unknown>, live: CashBalanceSnapshot) {
  return (Object.keys(live) as Array<keyof CashBalanceSnapshot>).every(
    (key) => Math.round(Number(snapshot[key]) * 100) === Math.round(live[key] * 100)
  );
}
