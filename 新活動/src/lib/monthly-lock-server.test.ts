import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Prisma } from '@prisma/client';
import { assertDateNotMonthlyLocked } from './monthly-lock-server';
import { buildMonthlyLockDescription } from './monthly-lock';

function fakeTx(description: string | null) {
  const calls: string[] = [];
  const tx = {
    $executeRaw: async () => calls.push('billing lock'),
    trackingItem: {
      findFirst: async () => {
        calls.push('read monthly lock');
        return description ? { id: 'lock', description, createdAt: new Date() } : null;
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { tx, calls };
}

// 先排隊、再用同一個交易讀月結：順序反了就會讀到鎖定前的舊狀態。
test('assertDateNotMonthlyLocked takes the billing lock before reading the monthly lock', async () => {
  const { tx, calls } = fakeTx(null);
  await assertDateNotMonthlyLocked(tx, 'site', new Date('2026-11-03'), 'finance');
  assert.deepEqual(calls, ['billing lock', 'read monthly lock']);
});

test('assertDateNotMonthlyLocked rejects only the locked scopes', async () => {
  const description = buildMonthlyLockDescription({ siteId: 'site', month: '2026-11', scopes: ['finance'], lockedBy: 'x', note: '' });
  await assert.rejects(assertDateNotMonthlyLocked(fakeTx(description).tx, 'site', new Date('2026-11-03'), 'finance'), /已月結鎖定/);
  await assertDateNotMonthlyLocked(fakeTx(description).tx, 'site', new Date('2026-11-03'), 'activities');
});
