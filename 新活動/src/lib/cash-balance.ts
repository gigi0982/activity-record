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

export function getPreviousMonthKey(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month.trim());
  if (!match) throw new Error('月份格式錯誤');
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const date = new Date(Date.UTC(year, monthNumber - 1, 1));
  date.setUTCMonth(date.getUTCMonth() - 1);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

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
