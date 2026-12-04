import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Prisma } from '@prisma/client';
import { QUICK_AUTO_CREATED_BY } from './quick-registration';
import { syncDriverDailyExpense } from './driver-expense';

type Row = { createdBy: string | null; category: string; amount: number; description?: string };

/** 只實作 helper 用到的幾個方法的記憶體替身。 */
function fakeTx({ trips, rows, feeRates = {} }: { trips: { fee: number | null }[]; rows: Row[]; feeRates?: object }) {
  return {
    rows,
    tx: {
      site: { findUnique: async () => ({ feeRates }) },
      driverTrip: { findMany: async () => trips },
      financeRecord: {
        count: async () => rows.filter((row) => row.createdBy !== QUICK_AUTO_CREATED_BY).length,
        deleteMany: async () => {
          for (let i = rows.length - 1; i >= 0; i--) if (rows[i].createdBy === QUICK_AUTO_CREATED_BY) rows.splice(i, 1);
        },
        create: async ({ data }: { data: Row }) => {
          rows.push(data);
        },
      },
    } as unknown as Prisma.TransactionClient,
  };
}

const date = new Date('2026-11-10T00:00:00.000Z');
const guarantee = { driverFee: 90, driverMinDaily: 400 };

describe('syncDriverDailyExpense', () => {
  it('records the salary once with the daily guarantee applied', async () => {
    const { tx, rows } = fakeTx({ trips: [{ fee: null }, { fee: null }], rows: [], feeRates: guarantee });
    await syncDriverDailyExpense(tx, 'sanxing', date);
    assert.deepEqual(rows.map((row) => [row.category, row.amount]), [['駕駛薪資', 400]]);
  });

  it('sums per-trip fees when the guarantee is off (a manual 90-dollar trip becomes a 90 expense)', async () => {
    const { tx, rows } = fakeTx({ trips: [{ fee: 90 }], rows: [] });
    await syncDriverDailyExpense(tx, 'sanxing', date);
    assert.deepEqual(rows.map((row) => row.amount), [90]);
  });

  it('replaces the previous automatic record instead of adding another', async () => {
    const { tx, rows } = fakeTx({
      trips: [{ fee: 90 }, { fee: 90 }],
      rows: [{ createdBy: QUICK_AUTO_CREATED_BY, category: '駕駛薪資', amount: 90 }],
    });
    await syncDriverDailyExpense(tx, 'sanxing', date);
    assert.deepEqual(rows.map((row) => row.amount), [180]);
  });

  it('removes the automatic record once the last trip is deleted', async () => {
    const { tx, rows } = fakeTx({
      trips: [],
      rows: [{ createdBy: QUICK_AUTO_CREATED_BY, category: '駕駛薪資', amount: 90 }],
    });
    await syncDriverDailyExpense(tx, 'sanxing', date);
    assert.deepEqual(rows, []);
  });

  it('leaves a hand-entered salary alone and does not double count', async () => {
    const manual = { createdBy: '王小明', category: '駕駛薪資', amount: 500 };
    const { tx, rows } = fakeTx({ trips: [{ fee: 90 }], rows: [manual] });
    await syncDriverDailyExpense(tx, 'sanxing', date);
    assert.deepEqual(rows, [manual]);
  });
});
