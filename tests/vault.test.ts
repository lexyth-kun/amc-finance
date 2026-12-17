import { describe, expect, it } from 'vitest';
import { countUserRecords, mergeVault, withoutDemo, type VaultData } from '../src/lib/vaultMerge.ts';
import { call, createTestDb, notify, pairPhone, registerUser, type TestEnv } from './helpers.ts';

const vault = (p: Partial<VaultData> = {}): VaultData => ({
  cards: [], transactions: [], categories: [{ id: 'food' }], bills: [], assets: [], goals: [], mortgages: [], installments: [], loans: [],
  budgets: {}, settings: {}, plan: {}, autoCursor: 0, ...p,
});
const ids = (v: VaultData) => (v.transactions as { id: string }[]).map((t) => t.id).sort();

describe('penggabungan vault', () => {
  it('tambahan di dua perangkat sama-sama dipertahankan', () => {
    const base = vault({ transactions: [{ id: 'a' }] });
    const m = mergeVault(base, vault({ transactions: [{ id: 'a' }, { id: 'b' }] }), vault({ transactions: [{ id: 'a' }, { id: 'c' }] }));
    expect(ids(m)).toEqual(['a', 'b', 'c']);
  });
  it('hapus di satu perangkat tetap terhapus, kecuali diubah di perangkat lain', () => {
    const base = vault({ transactions: [{ id: 'a', n: 1 }, { id: 'b', n: 1 }] });
    expect(ids(mergeVault(base, vault({ transactions: [{ id: 'b', n: 1 }] }), base))).toEqual(['b']);
    expect(ids(mergeVault(base, vault({ transactions: [{ id: 'b', n: 1 }] }), vault({ transactions: [{ id: 'a', n: 2 }, { id: 'b', n: 1 }] })))).toEqual(['a', 'b']);
  });
  it('login pertama dengan data lokal: tidak ada yang hilang, akun cloud menang bila bentrok', () => {
    const m = mergeVault(null, vault({ transactions: [{ id: 'lokal' }, { id: 'x', v: 'lokal' }], settings: { theme: 'dark' } }), vault({ transactions: [{ id: 'cloud' }, { id: 'x', v: 'cloud' }], settings: { theme: 'light' } }));
    expect(ids(m)).toEqual(['cloud', 'lokal', 'x']);
    expect(m.transactions).toContainEqual({ id: 'x', v: 'cloud' });
    expect(m.settings).toEqual({ theme: 'light' });
  });
  it('vault cloud kosong tidak menghapus data lokal', () => {
    const local = vault({ transactions: [{ id: 'a' }] });
    expect(mergeVault(null, local, {})).toEqual(local);
  });
  it('anggaran & pengaturan digabung per kunci; kursor Auto-Catat tidak mundur', () => {
    const base = vault({ budgets: { '2026-11': 1 }, settings: { theme: 'light', hide: false } });
    const m = mergeVault(base, { ...base, budgets: { '2026-11': 1, '2026-12': 5 }, autoCursor: 9 }, { ...base, settings: { theme: 'dark', hide: false }, autoCursor: 4 });
    expect(m.budgets).toEqual({ '2026-11': 1, '2026-12': 5 });
    expect(m.settings).toEqual({ theme: 'dark', hide: false });
    expect(m.autoCursor).toBe(9);
  });
  it('data contoh tidak ikut terbawa ke akun', () => {
    const v = vault({ transactions: [{ id: 'demo-tx-1' }, { id: 'nyata' }] });
    expect(countUserRecords(v)).toBe(1);
    expect(ids(withoutDemo(v))).toEqual(['nyata']);
  });
});

describe('API akun & sinkronisasi', () => {
  const fresh = (p: Partial<TestEnv> = {}): TestEnv => ({ DB: createTestDb(), INVITE_CODE: 'undangan-uji', ...p });

  it('health: configured true bila DB terpasang', async () => {
    expect((await call(fresh(), 'GET', '/api/health')).json).toMatchObject({ configured: true, driver: 'd1', registration: 'invite', autoNotif: true });
    expect((await call({} as TestEnv, 'GET', '/api/health')).json).toMatchObject({ configured: false });
    expect((await call(fresh({ REGISTRATION_OPEN: 'true' }), 'GET', '/api/health')).json.registration).toBe('open');
    expect((await call(fresh({ INVITE_CODE: undefined }), 'GET', '/api/health')).json.registration).toBe('closed');
  });
  it('pendaftaran butuh kode undangan, dan tebakan dibatasi', async () => {
    const env = fresh();
    const reg = (inviteCode?: string) => call(env, 'POST', '/api/auth/register', { body: { email: 'x@y.z', password: 'rahasia1', inviteCode } });
    expect((await reg()).json.code).toBe('BAD_INVITE');
    for (let i = 0; i < 9; i++) await reg('tebak' + i);
    expect((await reg('undangan-uji')).status).toBe(429);
    expect((await call(fresh({ INVITE_CODE: undefined }), 'POST', '/api/auth/register', { body: { email: 'x@y.z', password: 'rahasia1' } })).json.code).toBe('REGISTRATION_CLOSED');
  });
  it('login salah berulang dibatasi; login benar tetap jalan sebelum batas', async () => {
    const env = fresh();
    await registerUser(env, 'a@b.co');
    const login = (password: string) => call(env, 'POST', '/api/auth/login', { body: { email: 'a@b.co', password } });
    expect((await login('salah')).status).toBe(401);
    expect((await login('rahasia1')).status).toBe(200);
    for (let i = 0; i < 9; i++) await login('salah');
    expect((await login('rahasia1')).status).toBe(429);
  }, 20_000);
  it('dua perangkat: tulisan kedua di atas versi lama ditolak, bukan menimpa', async () => {
    const env = fresh();
    const { token } = await registerUser(env, 'a@b.co', { transactions: [{ id: 'awal' }] });
    const put = (baseVersion: number | undefined, id: string) => call(env, 'PUT', '/api/sync', { token, body: { baseVersion, data: { transactions: [{ id }] } } });
    expect((await put(1, 'dari-hp')).json.vaultMeta.version).toBe(2);
    const late = await put(1, 'dari-laptop');
    expect(late.status).toBe(409);
    expect(late.json.vault).toMatchObject({ version: 2, data: { transactions: [{ id: 'dari-hp' }] } });
    expect((await put(undefined, 'klien-lama')).status).toBe(426);
    const both = await Promise.all([put(2, 'p'), put(2, 'q')]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it('/me memberi tahu ada transaksi otomatis baru & jumlah yang perlu ditinjau', async () => {
    const env = fresh();
    const { token } = await registerUser(env);
    const phone = await pairPhone(env, token);
    await notify(env, phone, 'com.gojek.gopay', 'Pembayaran Rp25.000 berhasil');
    await notify(env, phone, 'com.gojek.gopay', 'Pembayaran Rp1.000 dan Rp2.000 berhasil');
    expect((await call(env, 'GET', '/api/auth/me', { token })).json.autoNotif).toEqual({ feedSeq: 1, reviewCount: 1 });
  });
  it('database tanpa migrasi Auto-Catat tetap bisa login & sinkron', async () => {
    const env = fresh();
    const { token } = await registerUser(env);
    env.DB.raw.exec('DROP TABLE auto_transaction_ops; DROP TABLE notification_ingest_events; DROP TABLE notification_rules');
    expect((await call(env, 'GET', '/api/auth/me', { token })).json.autoNotif).toBeNull();
    expect((await call(env, 'GET', '/api/v1/notifications/overview', { token })).json.code).toBe('MIGRATION_REQUIRED');
  });
});
