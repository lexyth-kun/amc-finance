import { expect, it } from 'vitest';
import { books, pack, project, unpack } from '../src/lib/workspaces.ts';
import { call, createTestDb, notify, pairPhone, registerUser } from './helpers.ts';
import { cardBalance } from '../src/lib/store.ts';
import type { Card, Transaction } from '../src/lib/types.ts';

it('legacy data survives switching, serialization and restore exactly once', () => {
  const card = { id: 'card', startingBalance: 1000 } as Card;
  const tx = { id: 'tx', cardId: 'card', type: 'expense', amount: 100, adminFee: 5, categoryId: 'food' } as Transaction;
  const s = unpack({ cards: [card], transactions: [tx] }, []);
  const other = project(books(s), 'amc');
  expect(other.transactions).toEqual([]);
  const restored = unpack(pack(other), []);
  expect(restored.transactions).toEqual([tx]);
  expect(cardBalance(restored.cards[0], restored.transactions)).toBe(895);
  expect(books(restored).flatMap((b) => b.cards)).toHaveLength(1);
});
it('partner cannot read or replace private data via join, feed, sync, conflict or login', async () => {
  const env = { DB: createTestDb(), REGISTRATION_OPEN: 'true' };
  const a = await registerUser(env, 'one@test.id', {
    transactions: [{ id: 'private' }],
    spaces: [{ id: 'amc', name: 'private' }],
  });
  const b = await registerUser(env, 'two@test.id');
  const phone = await pairPhone(env, a.token);
  await notify(env, phone, 'com.gojek.gopay', 'Pembayaran Rp25.000 berhasil');
  const token = b.token;
  const get = () => call(env, 'GET', '/api/sync', { token });
  expect(JSON.stringify(await get())).not.toContain('private');
  const join = await call(env, 'POST', '/api/partner/join', { token, body: { partnerCode: a.user.partnerCode } });
  expect(join.status).toBe(200);
  const v = join.json.vault;
  const put = () =>
    call(env, 'PUT', '/api/sync', {
      token,
      body: { baseVersion: v.version, data: { ...v.data, transactions: [{ id: 'house' }], spaces: [{ id: 'malicious' }] } },
    });
  expect((await put()).status).toBe(200);
  const conflict = await put();
  expect(conflict.status).toBe(409);
  const login = await call(env, 'POST', '/api/auth/login', { body: { email: 'two@test.id', password: 'rahasia1' } });
  for (const result of [join, await get(), conflict, login]) expect(JSON.stringify(result)).not.toContain('private');
  expect((await call(env, 'GET', '/api/v1/notifications/feed', { token })).json.ops).toEqual([]);
  const own = (await call(env, 'GET', '/api/sync', { token: a.token })).json.vault.data;
  expect(own.transactions).toEqual([{ id: 'private' }]);
  expect(own.spaces.map((x: { id: string }) => x.id)).toEqual(['amc', 'shared']);
  expect(own.spaces[1].transactions).toEqual([{ id: 'house' }]);
});
