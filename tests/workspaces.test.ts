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

import { applyWorkspaceOps } from '../src/lib/autoFeed.ts';
import { routeNotification } from '../src/lib/notif/routing.ts';

it('routes signed notifications by a unique pocket, deduplicates and requires explicit ambiguous confirmation', async () => {
  const data = pack(unpack({}, []));
  const amc = data.spaces.find((b) => b.id === 'amc')!;
  amc.cards = [{ id: 'j1', notificationKey: 'Kantong Bisnis', notificationProvider: 'gopay' } as Card];
  amc.categories = [{ id: 'hosting', name: 'Hosting', kind: 'expense', icon: '', color: '' }];
  amc.rules = [
    { id: 'a', cardId: 'j1', merchant: 'Altare.gg', description: 'Pembayaran', fromCategory: '', toCategory: 'hosting' },
  ];
  const env = { DB: createTestDb(), REGISTRATION_OPEN: 'true' };
  const { token } = await registerUser(env, 'pocket@test.id', data);
  const phone = await pairPhone(env, token);
  const send = (text: string) => notify(env, phone, 'com.gojek.gopay', text);
  const body = 'Pembayaran Rp25.000 di Altare.gg berhasil. Kantong Bisnis';
  expect((await send(body)).json.status).toBe('auto_posted');
  expect((await send(body)).json.status).toBe('duplicate_suppressed');
  const ambiguous = await send('Pembayaran Rp30.000 berhasil');
  expect(ambiguous.json.status).toBe('needs_review');
  const approve = (body: object) =>
    call(env, 'POST', '/api/v1/notifications/events/' + ambiguous.json.eventId + '/approve', { body, token });
  expect((await approve({})).status).toBe(400);
  expect((await approve({ workspaceId: 'freelance', accountId: 'j1' })).status).toBe(400);
  expect((await approve({ workspaceId: 'freelance', accountId: null })).status).toBe(200);
  const ops = (await call(env, 'GET', '/api/v1/notifications/feed', { token })).json.ops;
  expect(ops).toHaveLength(2);
  const all = applyWorkspaceOps(books(unpack(data, [])), ops, () => '');
  expect(all.find((b) => b.id === 'amc')?.transactions[0]).toMatchObject({
    categoryId: 'hosting',
    cardId: 'j1',
    amount: 25000,
  });
  expect(all.find((b) => b.id === 'freelance')?.transactions[0].amount).toBe(30000);
  expect(all[0].transactions).toHaveLength(0);
  const signal = { direction: 'expense' as const, family: 'gopay', merchant: 'Altare.gg', text: body, categoryId: null };
  data.cards = [...amc.cards];
  expect(routeNotification(data, signal)).toBeNull();
});

import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { mergeVault, type VaultData } from '../src/lib/vaultMerge.ts';
import { moveEntry, moveWallet } from '../src/lib/workspaces.ts';
import { partnerView } from '../src/lib/sharing.ts';
import { cashBalance } from '../src/lib/finance.ts';

it('upgrades populated SQLite, retaining the household ledger and leaving unlinked data private', () => {
  const db = new DatabaseSync(':memory:');
  const migrate = (name: string) => db.exec(readFileSync('migrations/' + name + '.sql', 'utf8'));
  migrate('0001_core');
  migrate('0002_auto_notif');
  const old = {
    autoCursor: 12,
    cards: [{ id: 'x', type: 'cash', startingBalance: 800 }],
    transactions: [{ id: 'old', type: 'expense', cardId: 'x', amount: 200 }],
  };
  for (const id of ['family', 'private'])
    db.prepare("INSERT INTO vaults VALUES (?,?,?,8,'','')").run(id, id, JSON.stringify(old));
  db.exec("INSERT INTO users VALUES ('p','p@test.id','P','','','pair','family','')");
  migrate('0003_workspaces');
  migrate('0004_workspace_routing');
  const get = (id: string) =>
    JSON.parse((db.prepare('SELECT data_json FROM vaults WHERE id=?').get(id) as { data_json: string }).data_json);
  expect(get('private')).toEqual(old);
  expect(partnerView(get('private')).cards).toBeUndefined();
  expect(partnerView(get('family')).transactions).toEqual(old.transactions);
  expect(get('family').autoCursor).toBe(12);
  const data = unpack(get('private'), []);
  expect(cashBalance(books(data)[0])).toBe(600);
  const next = moveWallet(data, 'x', 'amc')!;
  expect(next.cards).toHaveLength(0);
  expect(books(next).flatMap((b) => b.transactions)).toHaveLength(1);
  expect(books(next).reduce((n, b) => n + cashBalance(b), 0)).toBe(600);
  db.close();
});
it('merging simultaneous corrections keeps only one copy across all workspaces', () => {
  const s = unpack({ transactions: [{ id: 'x', amount: 15 } as Transaction] }, []);
  const vault = (state: typeof s): VaultData => ({ ...pack(state), plan: {}, settings: {}, autoCursor: 0 });
  const local = vault(moveEntry(s, 'x', 'amc', {})!);
  const remote = vault(moveEntry(s, 'x', 'freelance', {})!);
  const merged = mergeVault(vault(s), local, remote);
  expect(merged.transactions).toHaveLength(0);
  expect(merged.spaces?.flatMap((b) => b.transactions)).toHaveLength(1);
  expect(merged.spaces?.find((b) => b.id === 'amc')?.transactions[0].id).toBe('x');
});

it('can confirm into an initial workspace before the first full device sync', async () => {
  const env = { DB: createTestDb(), REGISTRATION_OPEN: 'true' };
  const { token } = await registerUser(env, 'new@test.id', {
    space: { id: 'personal', name: 'Personal', kind: 'personal', icon: 'P' },
  });
  const result = await call(env, 'POST', '/api/v1/notifications/simulate', {
    token,
    body: { items: [{ packageName: 'com.gojek.gopay', body: 'Pembayaran Rp21.000 berhasil' }] },
  });
  const ev = result.json.results[0];
  expect(ev.status).toBe('needs_review');
  const approve = (workspaceId: string) =>
    call(env, 'POST', '/api/v1/notifications/events/' + ev.eventId + '/approve', {
      token,
      body: { workspaceId, accountId: null },
    });
  expect((await approve('missing')).status).toBe(400);
  expect((await approve('amc')).status).toBe(200);
  expect((await call(env, 'GET', '/api/v1/notifications/feed', { token })).json.ops[0].payload).toMatchObject({
    workspaceId: 'amc',
    test: true,
  });
});
