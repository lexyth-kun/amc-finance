import { describe, expect, it } from 'vitest';
import { extractAmounts, parseNotification, parseRupiah, sanitizeBody, containsSensitive } from '../src/lib/notif/parser.ts';
import { PROVIDERS, isValidPackageName, providerByPackage } from '../src/lib/notif/providers.ts';

const PKG = {
  jago: 'com.jago.digitalBanking', seabank: 'id.co.bankbkemobile.digitalbank', mybca: 'com.bca.mybca.omni.android',
  bca: 'com.bca', blu: 'com.bcadigital.blu', bri: 'id.co.bri.brimo', livin: 'id.bmri.livin',
  superbank: 'id.co.bankfama.android', qita: 'id.co.bri.brimons', gopay: 'com.gojek.gopay', gojek: 'com.gojek.app',
  merchant: 'com.gojek.gopaymerchant', ovo: 'ovo.id', spay: 'com.shopeepay.id', shopee: 'com.shopee.id', dana: 'id.dana',
};
const p = (pkg: string, title: string, body: string) => parseNotification({ packageName: pkg, title, body });

describe('provider registry', () => {
  it('memetakan semua paket dari brief ke keluarga yang benar', () => {
    for (const pkg of ['com.gojek.gopay', 'com.gojek.app', 'com.gojek.gopaymerchant', 'com.gojek.gobiz']) {
      expect(providerByPackage(pkg)?.key).toBe('gopay');
    }
    for (const pkg of ['com.shopeepay.id', 'com.shopee.id']) expect(providerByPackage(pkg)?.key).toBe('shopeepay');
    expect(providerByPackage('com.bca')?.key).toBe(providerByPackage('com.bca.mybca.omni.android')?.key);
    expect(providerByPackage('com.bcadigital.blu')?.key).toBe('blu');
    expect(providerByPackage('id.co.superbank.app')?.key).toBe('superbank');
    expect(providerByPackage('id.co.bri.brimons')?.key).toBe('qita');
    expect(providerByPackage('id.co.bri.brimo')?.key).toBe('bri');
  });
  it('tidak ada paket yang dipakai dua provider', () => {
    const all = PROVIDERS.flatMap((x) => x.packages);
    expect(new Set(all).size).toBe(all.length);
    expect(all.every(isValidPackageName)).toBe(true);
  });
});

describe('pemasukan & pengeluaran per provider', () => {
  const cases: [string, string, string, string, 'expense' | 'income', number, string?][] = [
    ['jago', PKG.jago, 'Pembayaran berhasil', 'Pembayaran QRIS Rp25.000 ke Kopi Kenangan berhasil.', 'expense', 25000, 'Kopi Kenangan'],
    ['jago', PKG.jago, 'Uang masuk', 'Kamu menerima Rp1.500.000 dari BUDI SANTOSO.', 'income', 1500000, 'BUDI SANTOSO'],
    ['jago', PKG.jago, 'Transfer berhasil', 'Transfer Rp50.000 ke SITI dari Kantong Utama berhasil.', 'expense', 50000, 'SITI'],
    ['seabank', PKG.seabank, 'Transfer Masuk', 'Transfer masuk Rp200.000 dari ANDI ke rekening SeaBank kamu telah diterima.', 'income', 200000, 'ANDI'],
    ['seabank', PKG.seabank, 'Transaksi Berhasil', 'Pembayaran Rp 75.500 di Indomaret berhasil.', 'expense', 75500, 'Indomaret'],
    ['seabank', PKG.seabank, 'Bunga harian', 'Bunga Rp1.234 telah ditambahkan ke saldo kamu.', 'income', 1234],
    ['bca', PKG.mybca, 'Transfer Berhasil', 'Rp100.000 ke DEWI LESTARI', 'expense', 100000, 'DEWI LESTARI'],
    ['bca', PKG.bca, 'BCA mobile', 'm-Transfer BERHASIL Rp. 150.000,00 ke RUDI', 'expense', 150000, 'RUDI'],
    ['blu', PKG.blu, 'Dana masuk', 'Dana masuk IDR 300,000.00 dari PT. MAJU JAYA', 'income', 300000, 'PT MAJU JAYA'],
    ['bri', PKG.bri, 'BRImo', 'Transfer Rp1.000.000 ke rekening BCA berhasil. Biaya admin Rp2.500.', 'expense', 1000000],
    ['bri', PKG.bri, 'Dana Masuk', 'Rp450.000 telah masuk ke rekening Anda dari AGUS', 'income', 450000, 'AGUS'],
    ['mandiri', PKG.livin, 'Transaksi berhasil', 'Pembayaran Rp89.900 di ALFAMART berhasil', 'expense', 89900, 'ALFAMART'],
    ['mandiri', PKG.livin, 'Tarik Tunai Berhasil', 'Tarik tunai Rp500.000 berhasil', 'expense', 500000],
    ['superbank', PKG.superbank, 'Uang masuk', 'Kamu menerima transfer Rp75.000 dari RINA', 'income', 75000, 'RINA'],
    ['superbank', PKG.superbank, 'Pembayaran berhasil', 'Pembayaran Rp32.000 ke GRAB berhasil', 'expense', 32000, 'GRAB'],
    ['qita', PKG.qita, 'Transfer berhasil', 'Transfer Rp60.000 ke NINA berhasil', 'expense', 60000, 'NINA'],
    ['gopay', PKG.gopay, 'Pembayaran berhasil', 'Kamu bayar Rp18.000 ke Warung Bu Tini', 'expense', 18000, 'Warung Bu Tini'],
    ['gopay', PKG.gopay, 'GoPay', 'JOKO mengirim Rp40.000 ke kamu', 'income', 40000],
    ['gopay', PKG.gojek, 'Top up berhasil', 'Top up GoPay Rp100.000 berhasil. Saldo kamu Rp150.000.', 'income', 100000],
    ['gopay', PKG.merchant, 'Pembayaran diterima', 'Pembayaran QRIS Rp55.000 diterima', 'income', 55000],
    ['ovo', PKG.ovo, 'OVO', 'Pembayaran Rp27.000 di HokBen berhasil', 'expense', 27000, 'HokBen'],
    ['ovo', PKG.ovo, 'OVO', 'Kamu menerima Rp35.000 dari LINA', 'income', 35000, 'LINA'],
    ['shopeepay', PKG.spay, 'ShopeePay', 'Pembayaran Rp12.500 ke Mie Gacoan berhasil', 'expense', 12500, 'Mie Gacoan'],
    ['shopeepay', PKG.shopee, 'Isi Saldo Berhasil', 'Isi Saldo ShopeePay Rp50.000 berhasil', 'income', 50000],
    ['dana', PKG.dana, 'DANA', 'Kamu berhasil kirim uang Rp20.000 ke TONO', 'expense', 20000, 'TONO'],
    ['dana', PKG.dana, 'Uang Masuk', 'Kamu menerima uang Rp65.000 dari YANI', 'income', 65000, 'YANI'],
  ];
  it.each(cases)('%s: %s | %s | %s', (family, pkg, title, body, dir, amount, cp) => {
    const r = p(pkg, title, body);
    expect({ v: r.verdict, why: r.reason, f: r.family, d: r.direction, a: r.amount }).toEqual({
      v: 'transaction', why: 'recognized', f: family, d: dir, a: amount,
    });
    if (cp) expect(r.counterparty).toBe(cp);
  });

  it('pulsa / token di e-wallet adalah pengeluaran, bukan isi saldo', () => {
    const r = p(PKG.gopay, 'Berhasil', 'Top up pulsa Rp50.000 berhasil');
    expect([r.verdict, r.direction, r.amount]).toEqual(['transaction', 'expense', 50000]);
  });
  it('top up e-wallet dari aplikasi bank adalah pengeluaran', () => {
    const r = p(PKG.jago, 'Berhasil', 'Top up GoPay Rp100.000 berhasil');
    expect([r.verdict, r.direction, r.amount, r.kind]).toEqual(['transaction', 'expense', 100000, 'topup']);
    expect(r.mentions).toContain('gopay');
  });
  it('"diterima oleh" toko berarti uang keluar', () => {
    const r = p(PKG.livin, 'Info', 'Pembayaran Rp45.000 telah diterima oleh Toko Abadi');
    expect([r.direction, r.amount]).toEqual(['expense', 45000]);
  });
});

describe('nominal vs saldo, biaya, dan poin', () => {
  it('contoh dari brief: pembayaran 25.000 dengan saldo 1.250.000', () => {
    const r = p(PKG.gopay, 'GoPay', 'Pembayaran Rp25.000 berhasil. Saldo Anda Rp1.250.000');
    expect([r.verdict, r.direction, r.amount]).toEqual(['transaction', 'expense', 25000]);
  });
  it.each([
    ['Sisa saldo Rp1.250.000. Pembayaran Rp25.000 berhasil', 25000],
    ['Pembayaran Rp25.000 berhasil, sisa saldo Rp9.000', 25000],
    ['Pembayaran dengan saldo GoPay Rp25.000 berhasil', 25000],
    ['Pembayaran Rp25.000 berhasil. Kamu dapat 250 GoPay Coins', 25000],
  ])('%s', (body, amount) => {
    const r = p(PKG.gopay, '', body);
    expect(r.amount).toBe(amount);
    expect(r.direction).toBe('expense');
  });
  it('biaya admin dipisah dari nominal', () => {
    const r = p(PKG.bri, '', 'Transfer Rp1.000.000 ke BUDI berhasil. Biaya admin Rp6.500. Total Rp1.006.500');
    expect([r.verdict, r.amount, r.fee]).toEqual(['transaction', 1000000, 6500]);
  });
  it('potongan biaya admin bulanan tetap terbaca sebagai pengeluaran', () => {
    const r = p(PKG.bri, '', 'Biaya admin Rp10.000 telah didebet dari rekening Anda');
    expect([r.direction, r.amount]).toEqual(['expense', 10000]);
  });
  it('hanya info saldo → diabaikan', () => {
    expect(p(PKG.jago, 'Info', 'Saldo kamu saat ini Rp1.250.000').verdict).toBe('ignored');
  });
  it.each([
    ['25.000', 25000], ['25,000.00', 25000], ['1.250.000,50', 1250000], ['25000', 25000], ['25000.00', 25000], ['35', 35],
    ['1.25', null], ['12.34.567', null], ['2500.000', null], ['99.999.999.999', null],
  ])('parseRupiah(%s) = %s', (raw, want) => expect(parseRupiah(raw as string)).toBe(want));
  it('nominal besar tidak tertukar dengan saldo di tengah kalimat', () => {
    const { hits } = extractAmounts('Transfer Rp2.000.000 berhasil dan saldo Rp3.000.000');
    expect(hits.map((h) => [h.value, h.role])).toEqual([[2000000, 'transaction'], [3000000, 'balance']]);
  });
});

describe('penolakan keras: tidak boleh tercatat', () => {
  it.each([
    ['promo', 'Promo spesial! Cashback Rp50.000 untuk pembayaran QRIS hari ini'],
    ['diskon', 'Diskon hingga Rp100.000, yuk belanja sekarang!'],
    ['voucher', 'Kamu dapat voucher Rp25.000, klaim sekarang'],
    ['undian', 'Menangkan hadiah Rp1.000.000.000 di undian akhir tahun'],
    ['cashback promosi', 'Top up Rp100.000 dan dapatkan cashback Rp20.000'],
    ['pinjaman', 'Limit kamu naik! Ajukan pinjaman sampai Rp10.000.000'],
  ])('promosi: %s', (_n, body) => {
    for (const pkg of [PKG.gopay, PKG.shopee, PKG.jago, PKG.dana]) expect(p(pkg, 'Info', body).verdict).toBe('ignored');
  });
  it.each([
    ['gagal', 'Pembayaran Rp25.000 gagal. Silakan coba lagi.'],
    ['ditolak', 'Transfer Rp50.000 ke BUDI ditolak'],
    ['dibatalkan', 'Pesanan Rp75.000 telah dibatalkan'],
    ['kedaluwarsa', 'Pembayaran Rp75.000 sudah kedaluwarsa'],
    ['pending', 'Menunggu pembayaran Rp120.000 untuk pesananmu'],
    ['diproses', 'Transfer Rp50.000 ke BUDI sedang diproses'],
    ['belum bayar', 'Tagihan listrik Rp200.000 belum dibayar'],
    ['jatuh tempo', 'Tagihan kartu kredit Rp1.500.000 jatuh tempo 20 Des'],
    ['segera bayar', 'Segera bayar tagihan Rp350.000 kamu'],
    ['permintaan', 'BUDI meminta uang Rp50.000 dari kamu'],
    ['login', 'Login baru terdeteksi di perangkat baru'],
    ['chat', 'Pesan baru dari Driver: sudah di depan ya kak, Rp20.000'],
  ])('bukan transaksi: %s', (_n, body) => {
    const r = p(PKG.gopay, 'Info', body);
    expect(r.verdict).toBe('ignored');
    expect(r.amount).toBeNull();
  });
  it.each([
    'Kode OTP kamu 482913. Jangan berikan ke siapa pun',
    'Masukkan PIN untuk transfer Rp50.000',
    'CVV kartu virtual kamu 123',
    'Kode verifikasi: 9921',
    'Kode kamu 482913',
    'Transfer Rp50.000 berhasil. Jangan bagikan PIN & OTP Anda.',
    'Your verification code is 123456',
  ])('rahasia: %s', (body) => {
    expect(containsSensitive(body)).toBe(true);
    const r = p(PKG.bca, 'BCA', body);
    expect(r.verdict).toBe('sensitive');
    expect([r.amount, r.counterparty, r.refId]).toEqual([null, null, null]);
  });
  it('kata mirip PIN/OTP tidak salah ditolak', () => {
    expect(containsSensitive('Pembayaran Rp25.000 di Pinang Mart berhasil. Kode referensi 12345678')).toBe(false);
  });
  it('"masuk ke akun kamu" dengan nominal adalah uang masuk, bukan login', () => {
    const r = p(PKG.dana, 'DANA', 'Rp50.000 masuk ke akun kamu');
    expect([r.verdict, r.direction, r.amount]).toEqual(['transaction', 'income', 50000]);
  });
});

describe('ragu → kotak review, bukan saldo', () => {
  it.each([
    ['dua nominal', 'Pembayaran Rp25.000 dan Rp30.000 berhasil', 'ambiguous_amount'],
    ['total tidak cocok', 'Transfer Rp50.000 ke BUDI berhasil. Total Rp99.000', 'ambiguous_amount'],
    ['promo menempel pada bukti', 'Pembayaran Rp25.000 berhasil. Kamu dapat cashback Rp1.000!', 'promo_mixed'],
    ['arah bertentangan', 'Pembayaran masuk Rp25.000 berhasil', 'ambiguous_direction'],
    ['refund', 'Refund Rp25.000 berhasil dikembalikan ke saldo kamu', 'refund'],
    ['terjadwal', 'Transfer terjadwal Rp50.000 ke BUDI berhasil', 'scheduled'],
    ['tanpa penanda berhasil', 'Pembayaran QRIS Rp25.000 ke Toko Maju', 'no_success_marker'],
  ])('%s', (_n, body, why) => {
    const r = p(PKG.gopay, '', body);
    expect([r.verdict, r.reason]).toEqual(['review', why]);
  });
  it('aplikasi tak dikenal selalu ditinjau', () => {
    expect(p('com.bank.baru', '', 'Pembayaran Rp25.000 berhasil').reason).toBe('unknown_provider');
  });
  it('paket kustom memakai aturan provider yang dipilih pengguna', () => {
    const r = parseNotification({ packageName: 'com.qita.lain', providerKey: 'qita', body: 'Pembayaran Rp25.000 ke Toko A berhasil' });
    expect([r.verdict, r.family]).toEqual(['transaction', 'qita']);
  });
});

describe('sanitasi log', () => {
  it('menyamarkan rekening, HP, dan email tanpa merusak nominal', () => {
    const s = sanitizeBody('Transfer Rp25000000 ke 1234567890 (081234567890) budi@mail.com saldo Rp1.250.000');
    expect(s).toContain('Rp25000000');
    expect(s).toContain('Rp1.250.000');
    expect(s).not.toContain('1234567890');
    expect(s).not.toContain('081234567890');
    expect(s).not.toContain('budi@');
  });
});

describe('saldo yang bergerak vs sisa saldo', () => {
  const go = (body: string) => parseNotification({ packageName: 'com.gojek.gopay', title: 'GoPay', body });
  it('"saldo bertambah RpX" adalah nominal transaksi', () => {
    expect(go('Top up berhasil. Saldo GoPay bertambah Rp100.000 dari BCA')).toMatchObject({ verdict: 'transaction', direction: 'income', amount: 100_000 });
    expect(go('Top up berhasil. Saldo GoPay bertambah Rp100.000 menjadi Rp212.500')).toMatchObject({ direction: 'income', amount: 100_000 });
  });
  it('"saldo bertambah menjadi RpX" hanyalah sisa saldo', () => {
    expect(go('Top up berhasil. Saldo GoPay bertambah menjadi Rp212.500').amount).toBeNull();
  });
});
