import { beforeEach, describe, expect, it } from 'vitest';
import { call, createTestDb, notify, pairPhone, registerUser, type Phone, type TestEnv } from './helpers.ts';
import { applyOps, type FeedOp } from '../src/lib/autoFeed.ts';
import type { Transaction } from '../src/lib/types.ts';

const GOPAY = 'com.gojek.gopay', GOJEK = 'com.gojek.app', MERCHANT = 'com.gojek.gopaymerchant';
const JAGO = 'com.jago.digitalBanking', SEABANK = 'id.co.bankbkemobile.digitalbank', SPAY = 'com.shopeepay.id', SHOPEE = 'com.shopee.id';

let env: TestEnv;
let token: string;
let phone: Phone;
const T0 = Date.now() - 60 * 60_000;

beforeEach(async () => {
  env = { DB: createTestDb(), INVITE_CODE: 'undangan-uji' };
  token = (await registerUser(env)).token;
  phone = await pairPhone(env, token);
});

const feed = async (): Promise<FeedOp[]> => (await call(env, 'GET', '/api/v1/notifications/feed?after=0', { token })).json.ops;
/** Transaksi yang akhirnya dilihat pengguna di aplikasi. */
const ledger = async (): Promise<Transaction[]> => applyOps([], await feed(), { cards: [], categories: [] });
const events = async (list = 'all') => (await call(env, 'GET', `/api/v1/notifications/events?list=${list}`, { token })).json.events;
const act = (id: string, action: string, body: unknown = {}) => call(env, 'POST', `/api/v1/notifications/events/${id}/${action}`, { token, body });
/** Total bulanan menurut aturan aplikasi: transfer (exclude) tidak dihitung. */
const totals = (txs: Transaction[]) => {
  const sum = (type: string) => txs.filter((t) => t.type === type && !t.exclude).reduce((a, t) => a + t.amount + t.adminFee, 0);
  return { expense: sum('expense'), income: sum('income') };
};

describe('keamanan ingest', () => {
  it('menolak tanda tangan salah, HP tak dikenal, dan jam yang meleset > 5 menit', async () => {
    const body = 'Pembayaran Rp25.000 berhasil';
    expect((await notify(env, phone, GOPAY, body, { secret: 'salah' })).status).toBe(401);
    expect((await notify(env, { ...phone, deviceId: 'hp-lain' }, GOPAY, body)).status).toBe(401);
    expect((await notify(env, phone, GOPAY, body, { ts: Math.floor(Date.now() / 1000) - 301 })).json.code).toBe('STALE_TIMESTAMP');
    expect((await notify(env, phone, GOPAY, body, { ts: Math.floor(Date.now() / 1000) + 301 })).json.code).toBe('STALE_TIMESTAMP');
    expect((await call(env, 'POST', '/api/v1/ingest/notification', { raw: '{}' })).status).toBe(401);
    expect(await ledger()).toHaveLength(0);
  });
  it('tanda tangan tidak berlaku untuk isi yang diubah', async () => {
    const ok = await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 });
    expect(ok.status).toBe(200);
    const { hmacHex } = await import('../server/http.ts');
    const ts = String(Math.floor(Date.now() / 1000));
    const res = await call(env, 'POST', '/api/v1/ingest/notification', {
      raw: '{"package_name":"com.gojek.gopay","body":"Pembayaran Rp99.000 berhasil","posted_at":1}',
      headers: { 'X-AMC-Device-Id': phone.deviceId, 'X-AMC-Timestamp': ts, 'X-AMC-Signature': await hmacHex(phone.secret, `${ts}.{}`) },
    });
    expect(res.status).toBe(401);
  });
  it('HP nonaktif dan secret lama ditolak', async () => {
    await call(env, 'PATCH', `/api/v1/notifications/devices/${phone.deviceId}`, { token, body: { enabled: false } });
    expect((await notify(env, phone, GOPAY, 'Pembayaran Rp1.000 berhasil')).status).toBe(403);
    await call(env, 'PATCH', `/api/v1/notifications/devices/${phone.deviceId}`, { token, body: { enabled: true } });
    const rotated = (await call(env, 'POST', `/api/v1/notifications/devices/${phone.deviceId}/secret`, { token })).json;
    expect((await notify(env, phone, GOPAY, 'Pembayaran Rp1.000 berhasil')).status).toBe(401);
    expect((await notify(env, rotated, GOPAY, 'Pembayaran Rp1.000 berhasil')).status).toBe(200);
  });
  it('secret tidak pernah muncul di daftar perangkat', async () => {
    const o = await call(env, 'GET', '/api/v1/notifications/overview', { token });
    expect(JSON.stringify(o.json)).not.toContain(phone.secret);
  });
  it('OTP / PIN tidak meninggalkan jejak apa pun di database', async () => {
    for (const body of ['Kode OTP kamu 482913', 'Transfer Rp50.000 berhasil. Jangan bagikan PIN Anda']) {
      const r = await notify(env, phone, JAGO, body);
      expect([r.status, r.json.status, r.json.stored]).toEqual([200, 'rejected', false]);
    }
    const n = env.DB.raw.prepare('SELECT COUNT(*) AS n FROM notification_ingest_events').get() as { n: number };
    expect(n.n).toBe(0);
  });
  it('akun lain tidak bisa melihat atau mengubah notifikasi milik orang', async () => {
    await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 dan Rp30.000 berhasil', { at: T0 });
    const [ev] = await events('review');
    const other = await registerUser(env, 'lain@b.co');
    expect((await call(env, 'GET', '/api/v1/notifications/events', { token: other.token })).json.events).toHaveLength(0);
    expect((await call(env, 'POST', `/api/v1/notifications/events/${ev.id}/dismiss`, { token: other.token })).status).toBe(404);
    expect((await call(env, 'DELETE', `/api/v1/notifications/devices/${phone.deviceId}`, { token: other.token })).status).toBe(404);
  });
});

describe('anti-ganda', () => {
  it('GoPay mengirim 2 notifikasi dalam 5 detik → hanya 1 transaksi', async () => {
    const a = await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 ke Kopi Kenangan berhasil', { at: T0 });
    const b = await notify(env, phone, GOJEK, 'Kamu bayar Rp25.000 pakai GoPay', { at: T0 + 5_000 });
    expect(a.json.status).toBe('auto_posted');
    expect(b.json.status).toBe('duplicate_suppressed');
    expect(b.json.duplicateOf).toBe(a.json.eventId);
    const txs = await ledger();
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ type: 'expense', amount: 25000, source: 'auto', note: 'Kopi Kenangan' });
    expect(await events('duplicates')).toHaveLength(1); // tetap ada di log audit
  });
  it('dua notifikasi kembar yang tiba BERSAMAAN tetap 1 transaksi', async () => {
    for (let i = 0; i < 20; i++) {
      const at = T0 + i * 600_000 - 12_000_000;
      const rs = await Promise.all([GOPAY, GOJEK, GOPAY].map((pkg, k) => notify(env, phone, pkg, `Pembayaran Rp${i + 10}.000 berhasil`, { at: at + k })));
      expect(rs.filter((r) => r.json.status === 'auto_posted')).toHaveLength(1);
    }
    expect(await ledger()).toHaveLength(20);
  });
  it('kiriman ulang yang persis sama aman (idempoten)', async () => {
    const o = { at: T0, key: 'sama' };
    const a = await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', o);
    const b = await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', o);
    expect(b.json).toMatchObject({ eventId: a.json.eventId, status: 'auto_posted', reason: 'exact_duplicate' });
    expect(await ledger()).toHaveLength(1);
    expect(await events()).toHaveLength(1);
  });
  it('GoPay Merchant, Gojek, dan GoPay satu keluarga; Shopee & ShopeePay juga', async () => {
    await notify(env, phone, MERCHANT, 'Pembayaran QRIS Rp55.000 diterima', { at: T0 });
    expect((await notify(env, phone, GOPAY, 'Kamu menerima Rp55.000 dari pelanggan', { at: T0 + 2000 })).json.status).toBe('duplicate_suppressed');
    await notify(env, phone, SPAY, 'Pembayaran Rp12.500 ke Mie Gacoan berhasil', { at: T0 });
    expect((await notify(env, phone, SHOPEE, 'Pembayaran ShopeePay Rp12.500 berhasil', { at: T0 + 3000 })).json.status).toBe('duplicate_suppressed');
    expect(await ledger()).toHaveLength(2);
  });
  it('di luar 120 detik, atau nomor referensi berbeda → transaksi terpisah', async () => {
    await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 });
    expect((await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 + 121_000 })).json.status).toBe('auto_posted');
    await notify(env, phone, GOPAY, 'Pembayaran Rp9.000 berhasil. Ref: TRX10001', { at: T0 });
    expect((await notify(env, phone, GOPAY, 'Pembayaran Rp9.000 berhasil. Ref: TRX10002', { at: T0 + 5000 })).json.status).toBe('auto_posted');
    expect((await notify(env, phone, GOPAY, 'Pembayaran Rp9.000 berhasil. Ref: TRX10002', { at: T0 + 900_000 })).json.status).toBe('duplicate_suppressed');
    expect(await ledger()).toHaveLength(4);
  });
  it('nominal sama di aplikasi berbeda bukan duplikat', async () => {
    await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 });
    expect((await notify(env, phone, SPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 + 5000 })).json.status).toBe('auto_posted');
  });
  it('"Bukan Duplikat, Catat Terpisah" mencatat tepat satu kali walau diklik dua kali', async () => {
    await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 });
    const b = await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 + 30_000 });
    const [x, y] = await Promise.all([act(b.json.eventId, 'separate'), act(b.json.eventId, 'separate')]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect(await ledger()).toHaveLength(2);
  });
});

describe('tidak ada salah catat', () => {
  it('promo, gagal, dan pending tidak menyentuh saldo', async () => {
    for (const body of ['Promo cashback Rp50.000!', 'Pembayaran Rp25.000 gagal', 'Menunggu pembayaran Rp25.000']) {
      expect((await notify(env, phone, GOPAY, body, { at: T0 })).json.status).toBe('ignored_non_tx');
    }
    expect(await ledger()).toHaveLength(0);
  });
  it('isi chat tidak disimpan di log', async () => {
    await notify(env, phone, GOJEK, 'Pesan baru dari Pak Joko: ketemu di lobi ya', { at: T0 });
    expect(JSON.stringify(await events())).not.toContain('lobi');
  });
  it('nominal ambigu masuk review; Setujui mencatat, Abaikan tidak', async () => {
    const a = await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 dan Rp30.000 berhasil', { at: T0 });
    const b = await notify(env, phone, GOPAY, 'Pembayaran Rp5.000 dan Rp7.000 berhasil', { at: T0 });
    expect(a.json.status).toBe('needs_review');
    expect(await ledger()).toHaveLength(0);
    expect((await act(a.json.eventId, 'approve')).status).toBe(400); // nominal belum dipilih
    expect((await act(a.json.eventId, 'approve', { direction: 'expense', amount: 55000, note: 'Makan' })).status).toBe(200);
    expect((await act(b.json.eventId, 'dismiss')).status).toBe(200);
    expect((await act(b.json.eventId, 'approve', { amount: 1 })).status).toBe(409);
    expect(await ledger()).toMatchObject([{ amount: 55000, note: 'Makan', type: 'expense' }]);
  });
  it('mode "Masuk Review Dulu" dan aplikasi nonaktif dihormati', async () => {
    await call(env, 'PUT', '/api/v1/notifications/rules/gopay', { token, body: { mode: 'review_first', accountId: 'kartu-1' } });
    expect((await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { at: T0 })).json).toMatchObject({ status: 'needs_review', reason: 'review_first' });
    await call(env, 'PUT', '/api/v1/notifications/rules/gopay', { token, body: { enabled: false } });
    expect((await notify(env, phone, GOPAY, 'Pembayaran Rp26.000 berhasil', { at: T0 })).json).toMatchObject({ status: 'ignored_disabled', stored: false });
  });
  it('package ID kustom (Qita / lainnya) diterima setelah didaftarkan', async () => {
    const body = 'Pembayaran Rp25.000 ke Toko A berhasil';
    expect((await notify(env, phone, 'com.bank.lain', body, { at: T0 })).json.status).toBe('ignored_disabled');
    expect((await call(env, 'PUT', '/api/v1/notifications/rules/qita', { token, body: { packages: ['bukan paket'] } })).status).toBe(400);
    await call(env, 'PUT', '/api/v1/notifications/rules/qita', { token, body: { packages: ['com.bank.lain'] } });
    expect((await notify(env, phone, 'com.bank.lain', body, { at: T0 })).json.status).toBe('auto_posted');
    // Aplikasi tanpa aturan baca khusus hanya boleh masuk review, walau pengguna meminta otomatis.
    await call(env, 'PUT', '/api/v1/notifications/rules/bank-baru', { token, body: { displayName: 'Bank Baru', packages: ['com.bank.baru'], mode: 'auto_post' } });
    expect((await notify(env, phone, 'com.bank.baru', body, { at: T0 })).json.status).toBe('needs_review');
  });
  it('tanggal transaksi memakai zona waktu HP', async () => {
    const lateNight = Date.parse('2026-12-31T17:30:00Z'); // 00:30 WIB, 1 Januari
    const { localDate } = await import('../server/ingest.ts');
    expect(localDate(lateNight, 420)).toBe('2027-01-01');
    expect(localDate(lateNight, 0)).toBe('2026-12-31');
  });
});

describe('transfer antar dompet sendiri', () => {
  it('top up GoPay dari Jago → digabung, total bulanan 0', async () => {
    await notify(env, phone, JAGO, 'Top up GoPay Rp100.000 berhasil', { at: T0 });
    const b = await notify(env, phone, GOPAY, 'Top up GoPay Rp100.000 berhasil', { at: T0 + 20_000 });
    expect(b.json.status).toBe('transfer_matched');
    const txs = await ledger();
    expect(txs).toHaveLength(2);
    expect(new Set(txs.map((t) => t.transferId)).size).toBe(1);
    expect(totals(txs)).toEqual({ expense: 0, income: 0 });
  });
  it.each([1000, 2500, 6500])('transfer dengan biaya admin Rp%i: hanya biayanya yang jadi pengeluaran', async (fee) => {
    const out = (500_000 + fee).toLocaleString('id-ID');
    await notify(env, phone, SEABANK, 'Transfer masuk Rp500.000 dari ADI', { at: T0 + 60_000 });
    await notify(env, phone, JAGO, `Transfer Rp${out} ke SeaBank berhasil`, { at: T0 }); // urutan tiba terbalik
    const txs = await ledger();
    expect(totals(txs)).toEqual({ expense: fee, income: 0 });
    expect(txs.find((t) => t.transferRole === 'out')?.amount).toBe(500_000);
    expect(txs.find((t) => t.transferRole === 'fee')).toMatchObject({ amount: fee, note: 'Biaya admin transfer' });
  });
  it('"Bukan Transfer" mengembalikan dua transaksi terpisah dan tidak digabung lagi', async () => {
    await notify(env, phone, JAGO, 'Transfer Rp502.500 ke SeaBank berhasil', { at: T0 });
    const b = await notify(env, phone, SEABANK, 'Transfer masuk Rp500.000 dari ADI', { at: T0 + 10_000 });
    expect((await act(b.json.eventId, 'split')).status).toBe(200);
    const txs = await ledger();
    expect(txs).toHaveLength(2);
    expect(totals(txs)).toEqual({ expense: 502_500, income: 500_000 });
  });
  it('belanja yang kebetulan senilai uang masuk hanya DITAWARKAN, tidak digabung otomatis', async () => {
    const a = await notify(env, phone, JAGO, 'Pembayaran QRIS Rp50.000 ke Warung Sari berhasil', { at: T0 });
    await notify(env, phone, GOPAY, 'Kamu menerima Rp50.000 dari BUDI', { at: T0 + 30_000 });
    expect(totals(await ledger())).toEqual({ expense: 50_000, income: 50_000 });
    const ev = (await events('posted')).find((e: { id: string }) => e.id === a.json.eventId);
    expect(ev.transferPeerId).toBeTruthy();
    expect((await act(a.json.eventId, 'merge')).status).toBe(200);
    expect(totals(await ledger())).toEqual({ expense: 0, income: 0 });
  });
  it('menolak tawaran tidak mengubah transaksi', async () => {
    const a = await notify(env, phone, JAGO, 'Pembayaran QRIS Rp50.000 ke Warung Sari berhasil', { at: T0 });
    await notify(env, phone, GOPAY, 'Kamu menerima Rp50.000 dari BUDI', { at: T0 + 30_000 });
    expect((await act(a.json.eventId, 'keep-separate')).json.event.transferPeerId).toBeNull();
    expect((await act(a.json.eventId, 'merge')).status).toBe(409);
    expect(totals(await ledger())).toEqual({ expense: 50_000, income: 50_000 });
  });
  it('lebih dari 180 detik bukan transfer', async () => {
    await notify(env, phone, JAGO, 'Top up GoPay Rp100.000 berhasil', { at: T0 });
    expect((await notify(env, phone, GOPAY, 'Top up GoPay Rp100.000 berhasil', { at: T0 + 181_000 })).json.status).toBe('auto_posted');
  });
  it('kedua sisi tiba bersamaan → tetap satu pasangan', async () => {
    await Promise.all([
      notify(env, phone, JAGO, 'Top up GoPay Rp100.000 berhasil', { at: T0 }),
      notify(env, phone, GOPAY, 'Top up GoPay Rp100.000 berhasil', { at: T0 + 1 }),
    ]);
    const txs = await ledger();
    expect(txs).toHaveLength(2);
    expect(totals(txs)).toEqual({ expense: 0, income: 0 });
  });
});

describe('heartbeat, uji coba, dan simulator', () => {
  it('heartbeat memperbarui status HP dan mengirim daftar aplikasi', async () => {
    const r = await notify(env, phone, GOPAY, '-', { path: '/api/v1/ingest/heartbeat', extra: { battery_level: 77, charging: true, app_version: '1.0.0' } });
    expect(r.status).toBe(200);
    expect(r.json.providers.find((p: { key: string }) => p.key === 'gopay').packages).toContain(GOPAY);
    const o = (await call(env, 'GET', '/api/v1/notifications/overview', { token })).json;
    expect(o.devices[0]).toMatchObject({ online: true, batteryLevel: 77, charging: true, appVersion: '1.0.0' });
  });
  it('dry_run tidak menyimpan apa pun', async () => {
    const r = await notify(env, phone, GOPAY, 'Pembayaran Rp25.000 berhasil', { extra: { dry_run: true } });
    expect(r.json).toMatchObject({ dry_run: true, status: 'transaction', amount: 25000 });
    expect(await events()).toHaveLength(0);
  });
  it('simulator GoPay 2x lewat jalur yang sama → 1 transaksi', async () => {
    const r = await call(env, 'POST', '/api/v1/notifications/simulate', {
      token,
      body: { items: [{ packageName: GOPAY, body: 'Pembayaran Rp25.000 berhasil' }, { packageName: GOJEK, body: 'Pembayaran GoPay Rp25.000 berhasil', offsetMs: 5000 }] },
    });
    expect(r.json.results.map((x: { status: string }) => x.status)).toEqual(['auto_posted', 'duplicate_suppressed']);
    expect(await ledger()).toHaveLength(1);
  });
});

describe('checklist aplikasi dari HP', () => {
  const rule = (env: TestEnv, phone: Phone, extra: object) => notify(env, phone, 'x.y', '', { path: '/api/v1/ingest/rule', extra });
  it('mematikan bank bawaan langsung berlaku untuk notifikasi berikutnya', async () => {
    const env: TestEnv = { DB: createTestDb(), INVITE_CODE: 'i' };
    const { token } = await registerUser(env);
    const phone = await pairPhone(env, token);
    const off = await rule(env, phone, { provider_key: 'gopay', enabled: false });
    expect(off.json.providers.find((p: { key: string }) => p.key === 'gopay')).toMatchObject({ enabled: false });
    expect((await notify(env, phone, 'com.gojek.gopay', 'Pembayaran Rp25.000 berhasil')).json.stored).toBe(false);
    await rule(env, phone, { provider_key: 'gopay', enabled: true });
    expect((await notify(env, phone, 'com.gojek.gopay', 'Pembayaran Rp25.000 berhasil')).json.status).toBe('auto_posted');
  });
  it('aplikasi tambahan dari HP selalu masuk review, tidak pernah tercatat otomatis', async () => {
    const env: TestEnv = { DB: createTestDb(), INVITE_CODE: 'i' };
    const { token } = await registerUser(env);
    const phone = await pairPhone(env, token);
    const r = await rule(env, phone, { package_name: 'id.bni.wondr', display_name: 'wondr by BNI' });
    expect(r.json.providers.at(-1)).toMatchObject({ key: 'custom-id-bni-wondr', name: 'wondr by BNI', packages: ['id.bni.wondr'], enabled: true });
    expect((await notify(env, phone, 'id.bni.wondr', 'Transfer Rp50.000 ke Budi berhasil')).json.status).toBe('needs_review');
    expect((await rule(env, phone, { package_name: 'bukan paket' })).status).toBe(400);
  });
});
