import { expect, it } from 'vitest';
import { report, csv, range, jakartaDate } from '../src/lib/finance.ts';
import { books, unpack, moveEntry, project } from '../src/lib/workspaces.ts';
import { saveTransfer } from '../src/lib/transfer.ts';
import { useStore } from '../src/lib/store.ts';
import type { Transaction, Card } from '../src/lib/types.ts';
const period = { from: '2026-12-01', to: '2026-12-31' };
const wallet = (id: string) => ({ id, type: 'debit', startingBalance: 10000, name: id }) as Card;
function entry(
  id: string,
  amount: number,
  type: Transaction['type'] = 'income',
  patch: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    type,
    amount,
    note: id,
    date: '2026-12-20',
    categoryId: id,
    adminFee: 0,
    createdAt: '',
    cardId: 'b',
    pending: false,
    exclude: false,
    tags: [],
    repeat: 'never',
    reimbursed: 0,
    ...patch,
  };
}
it('balances both ledgers, skips internal transfers, records one fee and deletes the group', () => {
  const all = books(unpack({}, []));
  all[0].cards = [wallet('a'), wallet('c')];
  all[1].cards = [wallet('b')];
  useStore.setState(project(all, 'personal'));
  saveTransfer({ amount: 2000, fee: 500, fromId: 'a', toId: 'b', note: 'move', date: '2026-12-20' });
  saveTransfer({ amount: 2000, fee: 0, fromId: 'a', toId: 'c', note: 'internal', date: '2026-12-20' });
  const data = books(useStore.getState());
  const out = report(data, 'personal', period, 'day');
  expect(out.balance).toBe(17500);
  expect(out.net).toBe(-2500);
  const into = report(data, 'amc', period, 'day');
  expect(into.net).toBe(2000);
  expect(into.totals.sales).toBe(0);
  expect(report(data, 'all', period, 'day')).toMatchObject({
    balance: 29500,
    net: -500,
    totals: { income: 0, expense: 500 },
  });
  useStore.getState().remove('transactions', out.rows.find((r) => r.t.note === 'move')!.t.id);
  expect(books(useStore.getState()).flatMap((b) => b.transactions)).toHaveLength(2);
});
it('keeps deposits, tests, stock, operating fees and owner flows separate from sales', () => {
  const all = books(unpack({}, []));
  const b = all[1];
  b.cards = [wallet('b')];
  b.transactions = [
    entry('sales', 10000),
    entry('deposit', 2000),
    entry('test', 300, 'income', { categoryId: 'sales', test: true }),
    entry('stock', 2000, 'expense'),
    entry('hosting', 1000, 'expense', { adminFee: 50 }),
    entry('draw', 500, 'expense'),
    entry('refund', 100, 'expense'),
    entry('capital', 500),
    entry('pending', 200, 'income', { pending: true }),
    entry('future', 300, 'income', { date: '2027-01-01' }),
  ];
  const result = report(all, 'amc', period, 'week');
  expect(result.totals).toMatchObject({
    income: 12800,
    expense: 3650,
    operations: 1050,
    sales: 10000,
    deposit: 2000,
    tests: 300,
    refund: 100,
    capital: 500,
    stock: 2000,
    draw: 500,
  });
  expect(result.net).toBe(9150);
  expect(result.series).toEqual([['2026-12-14', { income: 12800, expense: 3650 }]]);
  expect(result.balance).toBe(19450);
});
it('uses Jakarta day boundaries, Monday weeks and inclusive custom CSV scope', () => {
  const day = jakartaDate(new Date('2026-12-20T17:00:00Z'));
  expect(day).toBe('2026-12-21');
  expect(range('day', period, day)).toEqual({ from: day, to: day });
  expect(range('week', period, '2026-12-20').from).toBe('2026-12-14');
  expect(range('month', period, day).from).toBe('2026-12-01');
  expect(range('year', period, day).from).toBe('2026-01-01');
  const all = books(unpack({}, []));
  all[0].transactions = [entry('private', 10)];
  all[2].transactions = [
    entry('design', 200, 'income', { date: period.from, cardId: null, note: '=SUM(1,2)' }),
    entry('web', 100, 'income', { date: period.to, cardId: null }),
    entry('outside', 100, 'income', { date: '2026-11-30' }),
  ];
  const result = report(all, 'freelance', range('custom', period), 'month');
  expect(result.totals.sales).toBe(300);
  expect(csv(result)).toContain("'=SUM(1,2)");
  expect(csv(result)).not.toMatch(/private|outside/);
  expect(csv(result).split('\r\n')).toHaveLength(3);
});
it('moves a correction once and requires a valid destination wallet', () => {
  const s = unpack({ transactions: [entry('x', 400, 'expense', { cardId: null })] }, []);
  expect(moveEntry(s, 'x', 'amc', { cardId: 'foreign' })).toBeNull();
  const moved = moveEntry(s, 'x', 'amc', { categoryId: 'hosting' })!;
  expect(moved.transactions).toEqual([]);
  expect(books(moved).flatMap((b) => b.transactions)).toHaveLength(1);
  expect(report(books(moved), 'all', period, 'day').net).toBe(-400);
});
