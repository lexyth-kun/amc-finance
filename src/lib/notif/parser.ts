/**
 * Parser notifikasi bank & e-wallet yang deterministik (tanpa AI / tebakan).
 *
 * Prinsip: uang hanya boleh tercatat otomatis bila KEEMPAT hal ini jelas sekaligus:
 *   1. formatnya dikenali oleh aturan provider,
 *   2. ada penanda transaksi berhasil,
 *   3. arahnya (masuk / keluar) tidak bertentangan,
 *   4. nominalnya tepat satu setelah saldo, biaya, dan poin dipisahkan.
 * Bila salah satu ragu → `needs_review`, tidak menyentuh saldo.
 */
import { providerByKey, providerByPackage, mentionedProviders, type ProviderDef } from './providers.ts';

export type Direction = 'expense' | 'income';
export type TxKind = 'purchase' | 'transfer' | 'topup' | 'withdraw' | 'refund' | 'salary' | 'other';
export type ParseVerdict = 'transaction' | 'review' | 'ignored' | 'sensitive';

export interface ParsedNotification {
  verdict: ParseVerdict;
  /** Alasan singkat (kode) untuk log audit. */
  reason: string;
  /** Kalimat siap tampil untuk pengguna. */
  message: string;
  family: string;
  direction: Direction | null;
  kind: TxKind;
  amount: number | null;
  /** Biaya admin bila disebut terpisah di teks. */
  fee: number;
  counterparty: string | null;
  refId: string | null;
  confidence: 'high' | 'medium' | 'low';
  /** Aturan yang cocok, mis. "gopay:pay-ok". */
  ruleId: string | null;
  /** Provider lain yang disebut di teks, petunjuk transfer antar dompet. */
  mentions: string[];
}

export interface NotificationInput {
  packageName: string;
  title?: string;
  body: string;
  /** Kunci provider bila paketnya kustom (dipetakan oleh aturan pengguna). */
  providerKey?: string;
}

/* ==================== NORMALISASI ==================== */

export function normalizeText(...parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const t = (p ?? '')
      .normalize('NFKC')
      .replace(/[\u200B-\u200F\u2060\uFEFF]/g, '')
      .replace(/[\u2212\u2013\u2014]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out.join('. ').replace(/([.!?])\. /g, '$1 ');
}

/* ==================== FILTER KERAS ==================== */

/** Teks rahasia: ditolak total dan TIDAK PERNAH disimpan, walaupun berisi transaksi. */
const SENSITIVE =
  /\b(o\.?t\.?p|pin|m-?pin|cvv2?|cvc2?|passcode|password|kata sandi|sandi|kode (?:verifikasi|rahasia|keamanan|otp|akses|masuk|login|aktivasi|konfirmasi|otorisasi|unik|referral otp)|(?:verification|security|access|login|auth\w*|one[- ]time) (?:code|pass\w*)|token (?:transaksi|keamanan|verifikasi)|verifikasi (?:kode|akun|identitas|login))\b/i;

/** "Kode kamu 482913" tanpa kata OTP. Kode transaksi / referensi / booking bukan rahasia. */
const CODE_WITH_DIGITS =
  /\b(?:kode|code)\b(?!\s*(?:ref|trans|trx|booking|pesanan|bayar|pembayaran|qr|toko|merchant|unik transfer|cabang))[^.\d]{0,24}\b\d{4,8}\b/i;

export const containsSensitive = (text: string): boolean => SENSITIVE.test(text) || CODE_WITH_DIGITS.test(text);

interface RejectRule {
  code: string;
  message: string;
  re: RegExp;
  /** Kata-katanya juga lazim di bukti transaksi, jadi hanya berlaku bila tidak ada nominal. */
  onlyWithoutAmount?: boolean;
}

/** Ditolak walaupun ada kata transaksi: uang jelas tidak berpindah. */
const HARD_REJECT: RejectRule[] = [
  {
    code: 'failed', message: 'Transaksi gagal, ditolak, dibatalkan, atau kedaluwarsa.',
    re: /\b(gagal|tidak berhasil|belum berhasil|ditolak|dibatalkan|pembatalan|batal|kedaluwarsa|kadaluarsa|kadaluwarsa|expired|failed|declined|rejected|cancell?ed|unsuccessful|tidak dapat diproses|saldo (?:anda |kamu )?tidak (?:cukup|mencukupi))\b/i,
  },
  {
    code: 'pending', message: 'Masih menunggu pembayaran atau sedang diproses.',
    re: /\b(menunggu|pending|(?:sedang|masih) (?:di)?proses|dalam proses|akan (?:diproses|didebet|didebit|dipotong|ditagih)|segera (?:bayar|lunasi|selesaikan|diproses)|selesaikan pembayaran|lanjutkan pembayaran|belum (?:di)?bayar|belum lunas|awaiting|waiting for|permintaan (?:pembayaran|transfer|uang|dana)|meminta (?:uang|dana|rp)|minta (?:uang|dana|rp)|tagih(?:an)? patungan)\b/i,
  },
  {
    code: 'chat', message: 'Pesan chat atau layanan pelanggan.',
    re: /\b(customer (?:service|care)|layanan pelanggan|pesan baru|chat (?:baru|dari)|membalas (?:pesan|chat)|new message|mengirim(?:kan)? pesan)\b/i,
  },
  {
    code: 'chat', message: 'Info pesanan atau pengemudi, bukan transaksi.', onlyWithoutAmount: true,
    re: /\b(driver(?:mu| kamu| anda)? (?:sudah|sedang|menuju|tiba|telah)|rate pesanan|beri (?:rating|ulasan))\b/i,
  },
  {
    code: 'login', message: 'Info login atau perangkat, bukan transaksi.',
    re: /\b(log ?in|sign(?:ed)? ?in|perangkat baru|device baru|new device|percobaan masuk|aktivitas masuk|masuk (?:dari|di|melalui) perangkat)\b/i,
  },
  {
    code: 'login', message: 'Info login atau perangkat, bukan transaksi.', onlyWithoutAmount: true,
    re: /\b(masuk ke akun|akun (?:anda|kamu|mu) (?:telah |sudah |berhasil )?(?:masuk|diakses|diblokir))\b/i,
  },
];

/** Pengingat tagihan. Ditolak, kecuali teksnya adalah bukti pembayaran berhasil (→ ditinjau manual). */
const BILL_REMINDER =
  /\b(jatuh tempo|tenggat|batas (?:akhir )?pembayaran|tagihan(?: \S+){0,4} (?:sudah|telah) (?:terbit|tersedia|keluar)|pengingat|reminder|jangan lupa (?:bayar|lunasi)|minimum pembayaran|due date)\b/i;

/** Transfer yang baru dijadwalkan belum tentu sudah memindahkan uang. */
const SCHEDULED = /\b(dijadwalkan|terjadwal|jadwal transfer|scheduled)\b/i;

/** Ciri promosi. Ditolak, kecuali teksnya juga memuat transaksi berhasil (→ ditinjau manual). */
const PROMO =
  /\b(promo(?:si)?|diskon|discount|voucher|vocer|kupon|coupon|cash ?back|undian|hadiah|berhadiah|gratis|free|bonus|giveaway|menangkan|pemenang|lucky|jackpot|angpao|flash sale|penawaran|spesial|s\/d rp|hingga rp|sampai rp|mulai (?:dari )?rp|hemat|klaim|claim|ajak teman|referral|undang teman|limit (?:kamu|anda)|ajukan|pinjaman|paylater tersedia|cicilan 0%|bunga (?:spesial|hingga)|yuk|ayo|buruan|syarat (?:&|dan) ketentuan|s&k|cek sekarang)\b/i;

/* ==================== PENANDA TRANSAKSI ==================== */

const SUCCESS =
  /\b(berhasil|sukses|successful(?:ly)?|success|selesai|completed|telah|sudah|diterima|menerima|terima|masuk|dikirim|terkirim|mengirim(?:i|kan)?|mentransfer|received|sent|paid|credited|debited|didebet|didebit|terdebet|terdebit|dikreditkan|ditransfer|dibayar(?:kan)?|membayar|bayar(?:an)?|kamu bayar|debit|kredit|db|cr)\b/i;

/*
 * Semua pola arah & aturan di bawah dijalankan pada teks yang nominalnya sudah diganti token "RpX",
 * sehingga titik ribuan tidak memutus kalimat.
 */
const EXPENSE_HARD: RegExp[] = [
  /\b(?:kamu|anda|lo)\s+(?:(?:telah|sudah|baru saja|berhasil)\s+)*(?:membayar|bayar|mengirim|kirim|mentransfer|transfer|belanja|menarik|tarik)\b/i,
  /\bberhasil (?:membayar|bayar|mengirim|kirim|mentransfer|transfer(?! masuk| dari)|menarik|tarik)\b/i,
  /\btransfer (?:telah |sudah )?(?:berhasil|sukses|successful)\b(?! (?:diterima|masuk))/i,
  /\b(?:pembayaran|bayar|pembelian|belanja|transaksi (?:qris|debit|kartu|belanja|pembelian|pembayaran|di|ke)|qris)\b/i,
  /\b(?:transfer|kirim (?:uang|dana|saldo)|pengiriman (?:uang|dana)|top ?-?up|isi (?:saldo|ulang)|pindah (?:uang|dana|saldo)|uang|dana|saldo)\b[^.]{0,60}?\b(?:ke|kepada|menuju)\b/i,
  /\b(?:transfer|uang|dana) keluar\b/i,
  /\b(?:tarik tunai|penarikan(?: tunai)?|withdrawal|tarik saldo)\b/i,
  /\b(?:didebet|didebit|terdebet|terdebit|pendebetan|debited|auto ?debet|auto ?debit|dipotong|terpotong|terpakai)\b/i,
  /\b(?:payment (?:to|of|at|successful)|paid to|you(?:'ve| have)? (?:paid|sent)|sent to|purchase)\b/i,
  /(?:^|[^\w])-\s?rpx\b/i,
  /\brpx\s*(?:db|dr)\b|\bmutasi (?:debet|debit|db)\b|\btransaksi debi?e?t\b/i,
];

const INCOME_HARD: RegExp[] = [
  /\b(?:kamu|anda|lo)\s+(?:(?:telah|sudah|baru saja|berhasil)\s+)*(?:menerima|terima)\b/i,
  /\b(?:dapat|dapatkan|mendapat|mendapatkan) (?:uang|dana|transfer|kiriman|saldo|rpx)\b/i,
  /\b(?:transfer|uang|dana|saldo|pembayaran|kiriman) masuk\b/i,
  /\b(?:terima|menerima|penerimaan) (?:transfer|uang|dana|saldo|kiriman|pembayaran|rpx)\b/i,
  /\b(?:transfer|uang|dana|kiriman|saldo|bunga)\b[^.]{0,60}?\b(?:telah |sudah |berhasil )?(?:diterima|masuk|ditambahkan|dikreditkan)\b/i,
  /\brpx\s+(?:telah |sudah |berhasil )*(?:masuk|diterima|ditambahkan|dikreditkan)\b/i,
  /\b(?:transfer|kiriman|uang|dana)\b[^.]{0,40}?\bdari\b/i,
  /\b(?:mengirim(?:i|kan)?|mentransfer|transfer|kirim)\b[^.]{0,40}?\b(?:kepadamu|kepada anda|ke kamu|ke anda|untukmu)\b/i,
  /\b(?:received|credited|money in|incoming)\b/i,
  /\b(?:refund|pengembalian dana|dana (?:telah |sudah )?dikembalikan)\b/i,
  /\b(?:gaji|payroll)\b/i,
  /(?:^|[^\w])\+\s?rpx\b/i,
  /\brpx\s*(?:cr|kr)\b|\bmutasi (?:kredit|cr)\b|\btransaksi kredit\b/i,
];

/** "ke rekening kamu" = tujuan milik sendiri, bukan petunjuk uang keluar. */
const OWN_DEST =
  /\b(?:ke|kepada)\s+(?:(?:rekening|akun|kantong|saldo|dompet)(?:mu\b|\s+(?:[\w-]+\s+){0,3}?(?:kamu|anda)\b)|kamu\b|anda\b)|\bkepadamu\b/gi;
/** "dari rekening / kantong …" = sumber dana sendiri, bukan petunjuk uang masuk. */
const OWN_SOURCE = /\bdari\s+(?:rekening|kantong|saldo|akun|kartu|tabungan|sumber dana|pocket|dompet)\b/gi;

/** "isi saldo / top up" di aplikasi e-wallet berarti saldo bertambah, kecuali membeli pulsa, game, dsb. */
const TOPUP = /\b(?:top ?-?up|isi saldo|isi ulang)\b/i;
const TOPUP_GOODS = /\b(?:pulsa|paket data|kuota|game|diamond|token(?: listrik)?|pln|e-?money|flazz|brizzi|tap ?cash|e-?toll|steam|google play)\b/i;

/* ==================== NOMINAL ==================== */

export interface AmountHit {
  value: number;
  index: number;
  role: 'transaction' | 'balance' | 'fee' | 'total' | 'reward' | 'limit';
}

/** "25.000", "25,000.00", "1.250.000,50", "25000" → rupiah bulat. null bila bentuknya tidak wajar. */
export function parseRupiah(raw: string): number | null {
  let s = raw.replace(/[.,]+$/, '').replace(/\s/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const dec = s.match(/^(.*\d)([.,])(\d{1,2})$/);
  if (dec) {
    // Dua digit terakhir hanya boleh desimal bila sisanya tidak memakai pemisah yang sama: 25.000,00 / 25,000.00 / 25000.00
    if (dec[1].includes(dec[2])) return null;
    if (!/[.,]/.test(dec[1]) && dec[1].length < 4) return null; // "25.00" bisa berarti 25 atau 25.000
    s = dec[1];
  }
  const groups = s.split(/[.,]/);
  if (groups.length > 1 && (groups[0].length > 3 || groups.slice(1).some((g) => g.length !== 3))) return null;
  const n = Number(groups.join(''));
  return Number.isSafeInteger(n) && n > 0 && n <= 10_000_000_000 ? n : null;
}

const AMOUNT = /(?:rp\.?|idr)\s*\.?\s*(\d(?:[\d.,]*\d)?)(?:\s*(rb|ribu|k|jt|juta|m|miliar)\b)?/gi;

function roleOf(text: string, start: number, end: number): AmountHit['role'] {
  // Konteks kiri dibatasi kalimat/klausa yang sama, supaya "berhasil. Saldo Anda Rp…" tidak menular ke nominal lain.
  const left = text.slice(Math.max(0, start - 60), start).split(/[.;!?\n|]|\b(?:dan|lalu|kemudian)\b/i).pop()!.toLowerCase();
  const right = text.slice(end, end + 28).toLowerCase();
  const near = left.split(/(?:rp|idr)\s*[\d.,]+/).pop()!;

  // "Saldo Rp50.000 berhasil ditambahkan / masuk / dikirim" membicarakan nominal transaksi, bukan sisa saldo.
  const movesBalance =
    /\b(?:isi|pengisian|top ?-?up|tambah(?:an)?|kirim|transfer|terima|menerima|penerimaan|pindah|tarik|penarikan|dengan|pakai|menggunakan|memakai|via|melalui|dari|potong)\s+saldo\b[^:]*$/.test(near) ||
    // "Saldo GoPay bertambah Rp100.000", tetapi bukan "saldo bertambah menjadi Rp100.000".
    /\bsaldo\b[^:]*\b(?:bertambah|berkurang|ditambah|dikurangi|terpotong|dipotong|didebet|didebit|dikreditkan|masuk)\s*(?:sebesar|senilai|sejumlah)?\s*$/.test(near) ||
    (/\bsaldo\b/.test(near) && /^\s*(?:telah |sudah |berhasil )*(?:masuk|ditambahkan|diterima|dikirim|dikreditkan|terkirim)/.test(right));
  if (!movesBalance && /\b(?:saldo|sisa|balance|bal)\b/.test(near)) return 'balance';
  if (/\b(?:jadi|menjadi|tersisa)\s*$/.test(near)) return 'balance';
  if (/\b(?:limit|plafon)\b/.test(near)) return 'limit';
  if (/\b(?:cash ?back|diskon|potongan|bonus|hemat|reward|poin|points?|koin|coins?|promo|voucher)(?:\s+\w+){0,2}\s*[:(]?\s*$/.test(near)) return 'reward';
  if (/\b(?:biaya(?: (?:admin\w*|transfer|layanan|transaksi|penanganan))?|admin(?: fee)?|fee|ongkos(?: kirim)?)\s*(?:sebesar|senilai)?\s*[:=(]?\s*$/.test(near)) return 'fee';
  if (/^\s*(?:cash ?back|poin|koin|coins?)\b/.test(right)) return 'reward';
  if (/\b(?:total)\b[^,]*$/.test(near)) return 'total';
  return 'transaction';
}

export function extractAmounts(text: string): { hits: AmountHit[]; malformed: boolean } {
  const hits: AmountHit[] = [];
  let malformed = false;
  for (const m of text.matchAll(AMOUNT)) {
    const start = m.index!;
    const end = start + m[0].length;
    const role = roleOf(text, start, end);
    let value = parseRupiah(m[1]);
    if (m[2]) {
      // "Rp50rb" / "Rp1,5jt" lazim di iklan, jarang di bukti transaksi: baca, tetapi tandai tidak baku.
      const mul = /^(rb|ribu|k)$/i.test(m[2]) ? 1_000 : /^(jt|juta)$/i.test(m[2]) ? 1_000_000 : 1_000_000_000;
      const base = Number(m[1].replace(',', '.'));
      value = Number.isFinite(base) ? Math.round(base * mul) : null;
      malformed = true;
    }
    if (value === null) malformed = true;
    else hits.push({ value, index: start, role });
  }
  return { hits, malformed };
}

interface AmountDecision { amount: number | null; fee: number; reason: 'ok' | 'none' | 'ambiguous' }

function decideAmount(hits: AmountHit[], malformed: boolean): AmountDecision {
  const uniq = (role: AmountHit['role']) => [...new Set(hits.filter((h) => h.role === role).map((h) => h.value))];
  const tx = uniq('transaction');
  const totals = uniq('total');
  const fees = uniq('fee');
  const fee = fees.length === 1 ? fees[0] : 0;

  if (malformed || fees.length > 1 || totals.length > 1) {
    return { amount: tx.length === 1 ? tx[0] : null, fee, reason: tx.length || totals.length ? 'ambiguous' : 'none' };
  }
  if (tx.length === 1) {
    // Total yang disebut harus cocok dengan nominal (± biaya); kalau tidak, ada angka yang belum dipahami.
    const total = totals[0];
    if (total !== undefined && total !== tx[0] && total !== tx[0] + fee) return { amount: tx[0], fee, reason: 'ambiguous' };
    return { amount: tx[0], fee, reason: 'ok' };
  }
  if (tx.length === 0) {
    if (totals.length === 0 && fees.length === 1 && hits.every((h) => h.role === 'fee' || h.role === 'balance')) {
      return { amount: fees[0], fee: 0, reason: 'ok' }; // "Biaya admin Rp10.000 telah didebet"
    }
    if (totals.length === 1) return { amount: totals[0] - fee > 0 ? totals[0] - fee : totals[0], fee, reason: 'ok' };
    return { amount: null, fee, reason: 'none' };
  }
  return { amount: null, fee, reason: 'ambiguous' };
}

/* ==================== ATURAN PER PROVIDER ==================== */

interface ProviderRule {
  id: string;
  direction: Direction;
  kind: TxKind;
  re: RegExp;
  /** Batasi ke paket tertentu (mis. aplikasi merchant). */
  only?: 'merchant' | 'consumer';
}

/** Ganti setiap nominal dengan token RpX agar pola kalimat tidak terganggu titik ribuan. */
export const maskAmounts = (text: string) => text.replace(AMOUNT, 'RpX');

const R = (s: string) => new RegExp(s.replace(/RP/g, String.raw`\brpx\b`), 'i');
const OK = String.raw`(?:berhasil|sukses|selesai|successful|success|completed)`;

/** Bentuk kalimat baku yang dipakai hampir semua aplikasi bank Indonesia. */
const BANK_COMMON: ProviderRule[] = [
  { id: 'trf-in', direction: 'income', kind: 'transfer', re: R(String.raw`\b(?:transfer|uang|dana) masuk\b.*RP|RP.*\b(?:transfer|uang|dana) masuk\b`) },
  { id: 'recv', direction: 'income', kind: 'transfer', re: R(String.raw`\b(?:menerima|terima)\b[^.]{0,40}RP|RP\s+(?:telah |sudah |berhasil )*(?:diterima|masuk|dikreditkan)\b|\b(?:transfer|dana|uang)\b[^.]{0,20}RP[^.]{0,20}\b(?:diterima|masuk)\b`) },
  { id: 'trf-from', direction: 'income', kind: 'transfer', re: R(String.raw`\b(?:transfer|dana|uang)\b[^.]{0,20}RP[^.]{0,10}\bdari\b|\b(?:transfer|dana|uang) dari\b[^.]{0,60}RP`) },
  { id: 'mut-cr', direction: 'income', kind: 'other', re: R(String.raw`RP\s*(?:cr|kr)\b|\b(?:mutasi|transaksi) kredit\b.*RP`) },
  { id: 'withdraw', direction: 'expense', kind: 'withdraw', re: R(String.raw`\b(?:tarik tunai|penarikan(?: tunai)?)\b.*RP|RP.*\b(?:tarik tunai|penarikan)\b`) },
  { id: 'interest', direction: 'income', kind: 'other', re: R(String.raw`\bbunga\b.*RP.*\b(?:masuk|diterima|ditambahkan|dikreditkan)\b`) },
  { id: 'topup-out', direction: 'expense', kind: 'topup', re: R(String.raw`\b(?:top ?-?up|isi saldo|isi ulang)\b.*RP|RP.*\b(?:top ?-?up|isi saldo)\b`) },
  { id: 'trf-out', direction: 'expense', kind: 'transfer', re: R(String.raw`\b(?:transfer|kirim|pengiriman|mengirim|mentransfer)\b.*RP.*\b(?:ke|kepada|${OK})\b|\btransfer (?:keluar|ke)\b.*RP|\btransfer\b[^.]{0,30}${OK}.*RP|RP[^.]{0,20}\b(?:ditransfer|dikirim|terkirim)\b`) },
  { id: 'pay-ok', direction: 'expense', kind: 'purchase', re: R(String.raw`\b(?:pembayaran|bayar|membayar|pembelian|belanja|transaksi|qris)\b.*RP|RP.*\b(?:pembayaran|dibayar|belanja|pembelian|transaksi)\b`) },
  { id: 'mut-db', direction: 'expense', kind: 'other', re: R(String.raw`RP\s*(?:db|dr)\b|\b(?:mutasi|transaksi) debi?e?t\b.*RP|\b(?:didebet|didebit|terdebet|terdebit|pendebetan|auto ?debi?e?t|dipotong)\b.*RP|RP.*\b(?:didebet|didebit|terdebet|terdebit)\b`) },
];

const EWALLET_COMMON: ProviderRule[] = [
  { id: 'merchant-in', direction: 'income', kind: 'purchase', only: 'merchant', re: R(String.raw`\b(?:pembayaran|transaksi|qris|order|pesanan)\b.*RP|RP.*\b(?:diterima|masuk|pembayaran|qris)\b`) },
  { id: 'recv', direction: 'income', kind: 'transfer', re: R(String.raw`\b(?:menerima|terima|dapat)\b[^.]{0,40}RP|RP\s+(?:telah |sudah |berhasil )*(?:diterima|masuk|ditambahkan)\b|\b(?:transfer|uang|dana|saldo) masuk\b.*RP|\b(?:transfer|uang|dana|saldo)\b[^.]{0,20}RP[^.]{0,20}\b(?:diterima|masuk|ditambahkan|dari)\b`) },
  { id: 'recv-from', direction: 'income', kind: 'transfer', re: R(String.raw`\b(?:mengirim(?:i|kan)?|mentransfer|transfer|kirim)\b[^.]{0,40}RP[^.]{0,20}\b(?:kepadamu|kepada anda|ke kamu|ke anda|untukmu)\b`) },
  { id: 'goods', direction: 'expense', kind: 'purchase', re: R(String.raw`\b(?:top ?-?up|isi ulang)\b.*\b(?:pulsa|paket data|kuota|game|diamond|token|pln|e-?money|flazz|brizzi|e-?toll|steam|google play)\b`) },
  { id: 'topup-in', direction: 'income', kind: 'topup', re: R(String.raw`\b(?:top ?-?up|isi saldo|isi ulang)\b.*RP|RP.*\b(?:top ?-?up|isi saldo)\b`) },
  { id: 'withdraw', direction: 'expense', kind: 'withdraw', re: R(String.raw`\b(?:tarik (?:tunai|saldo)|penarikan)\b.*RP`) },
  { id: 'send', direction: 'expense', kind: 'transfer', re: R(String.raw`\b(?:transfer|kirim|mengirim|mentransfer|pengiriman)\b.*RP.*\b(?:ke|kepada|${OK})\b|\btransfer (?:keluar|ke)\b.*RP|\b(?:transfer|kirim \w+)\b[^.]{0,30}${OK}.*RP|RP[^.]{0,20}\b(?:ditransfer|dikirim|terkirim)\b`) },
  { id: 'pay-ok', direction: 'expense', kind: 'purchase', re: R(String.raw`\b(?:pembayaran|bayar|membayar|pembelian|belanja|transaksi|qris)\b.*RP|RP.*\b(?:pembayaran|dibayar|belanja|pembelian|transaksi)\b`) },
];

/** Bentuk khas tiap aplikasi, diperiksa sebelum aturan umum. */
const SPECIFIC: Record<string, ProviderRule[]> = {
  jago: [
    { id: 'pocket-out', direction: 'expense', kind: 'purchase', re: R(String.raw`\bRP\s+(?:telah |sudah |berhasil )*(?:terpakai|dibayarkan|dipakai|keluar)\b`) },
    { id: 'pocket-in', direction: 'income', kind: 'transfer', re: R(String.raw`\b(?:kantong|pocket)\b[^.]{0,40}\b(?:menerima|bertambah|terisi)\b.*RP`) },
  ],
  bca: [
    { id: 'mbca-cr', direction: 'income', kind: 'transfer', re: R(String.raw`\b(?:m-?bca|bca)\b.*\b(?:cr|kredit|trsf e-?banking cr)\b.*RP`) },
    { id: 'mbca-db', direction: 'expense', kind: 'other', re: R(String.raw`\b(?:m-?bca|bca)\b.*\b(?:db|debet|trsf e-?banking db)\b.*RP`) },
  ],
  bri: [
    { id: 'brimo-in', direction: 'income', kind: 'transfer', re: R(String.raw`\bRP[^.]{0,20}\b(?:masuk ke|telah masuk)\b`) },
  ],
  mandiri: [
    { id: 'livin-spend', direction: 'expense', kind: 'purchase', re: R(String.raw`\b(?:transaksi|belanja)\b[^.]{0,60}\b(?:kartu debit|debit|livin)\b.*RP`) },
  ],
  gopay: [
    { id: 'gojek-trip', direction: 'expense', kind: 'purchase', only: 'consumer', re: R(String.raw`\b(?:go(?:ride|car|food|send|mart|shop|tagihan|bills|pulsa)|gotransit)\b.*RP.*\b(?:dibayar|berhasil|selesai)\b`) },
  ],
  shopeepay: [
    { id: 'order-paid', direction: 'expense', kind: 'purchase', re: R(String.raw`\b(?:pesanan|order)\b[^.]{0,60}\b(?:dibayar|berhasil dibayar)\b.*RP|\b(?:pesanan|order)\b.*RP.*\b(?:dibayar|berhasil dibayar)\b`) },
  ],
};

/* ==================== LAWAN TRANSAKSI & REFERENSI ==================== */

const CP_STOP =
  /\s+(?:sebesar|senilai|sejumlah|rp\b|idr\b|berhasil|sukses|telah|sudah|pada|tanggal|tgl|jam|pukul|via|dengan|menggunakan|pakai|melalui|no\.?\s?ref|ref\b|saldo|sisa|biaya|diterima|masuk|dikirim|untuk|dari (?:rekening|kantong|saldo|akun|kartu|tabungan|dompet)|ke rekening|selesai|di aplikasi|kepadamu|kepada anda)\b.*$/i;

function cleanCounterparty(raw: string): string | null {
  const s = raw
    .replace(CP_STOP, '')
    .replace(/\b\d{6,}\b/g, '')
    .replace(/[*•xX]{2,}\d*/g, '')
    .replace(/^[\s:,'"-]+|[\s:,.!'"(-]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (s.length < 2 || s.length > 48) return null;
  if (/^(?:rekening|akun|kamu|anda|mu|saldo|dompet|merchant|toko|sini|aplikasi|rp|idr|nomor|no)$/i.test(s)) return null;
  return s;
}

function extractCounterparty(text: string, direction: Direction | null): string | null {
  const name = String.raw`([A-Za-z0-9](?:[^.!;|\n]|\.(?=\w)){1,60})`;
  const src = text.replace(/\b(PT|CV|UD)\.\s*/g, '$1 ');
  const pats =
    direction === 'income'
      ? [new RegExp(String.raw`\bdari\s+${name}`, 'i'), new RegExp(String.raw`\bfrom\s+${name}`, 'i'), new RegExp(String.raw`^(?:[^.]*\.\s*)?([A-Z][\w .'-]{2,40}?)\s+(?:mengirim|mentransfer|transfer)\b`)]
      : [
          new RegExp(String.raw`\b(?:ke|kepada)\s+(?!rekening\b|akun\b)${name}`, 'i'),
          new RegExp(String.raw`\b(?:di|at|merchant)\s+${name}`, 'i'),
          new RegExp(String.raw`\b(?:untuk|to)\s+${name}`, 'i'),
        ];
  for (const re of pats) {
    const m = src.match(re);
    const c = m && cleanCounterparty(m[1]);
    if (c) return c;
  }
  return null;
}

/** Nomor referensi yang disebut eksplisit. Harus memuat angka agar kata biasa tidak terambil. */
export function extractRefId(text: string): string | null {
  const m = text.match(
    /\b(?:no(?:mor)?\.?\s*)?(?:ref(?:erensi|erence)?|rrn|trx(?:\s?id)?|id\s?transaksi|transaction id|order id|no\.?\s?(?:transaksi|pesanan))(?:\s*(?:id|no\.?|number))?\s*[:#.]?\s*([A-Za-z0-9][A-Za-z0-9/-]{4,39})/i,
  );
  return m && /\d{3,}/.test(m[1]) ? m[1].toUpperCase() : null;
}

/* ==================== SANITASI LOG ==================== */

/** Samarkan nomor rekening / HP / kartu dan email sebelum teks disimpan di log. Nominal tetap terbaca. */
export function sanitizeBody(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
    .replace(/(?:\+62|\b0)8[\d -]{7,14}\d/g, (d) => '••••' + d.replace(/\D/g, '').slice(-4))
    .replace(/(?<![\d.,])(?<!rp\s?)(?<!rp\.\s?)(?<!idr\s?)(?:\d{8,19}|\d{4}(?:[ -]\d{4}){2,4})(?![\d.,]*\d)/gi, (d) => '••••' + d.replace(/\D/g, '').slice(-4))
    .slice(0, 500);
}

/* ==================== PARSER UTAMA ==================== */

function base(family: string): Omit<ParsedNotification, 'verdict' | 'reason' | 'message'> {
  return {
    family, direction: null, kind: 'other', amount: null, fee: 0, counterparty: null, refId: null,
    confidence: 'low', ruleId: null, mentions: [],
  };
}

export function resolveProvider(input: Pick<NotificationInput, 'packageName' | 'providerKey'>): ProviderDef | undefined {
  return (input.providerKey ? providerByKey(input.providerKey) : undefined) ?? providerByPackage(input.packageName);
}

export function parseNotification(input: NotificationInput): ParsedNotification {
  const provider = resolveProvider(input);
  const family = provider?.key ?? input.packageName.toLowerCase();
  const text = normalizeText(input.title, input.body);
  const b = base(family);

  if (containsSensitive(text)) {
    return { ...b, verdict: 'sensitive', reason: 'sensitive', message: 'Berisi OTP, PIN, atau kode rahasia. Ditolak dan tidak disimpan.' };
  }
  if (!text) return { ...b, verdict: 'ignored', reason: 'empty', message: 'Notifikasi kosong.' };

  const { hits, malformed } = extractAmounts(text);
  const hasAmount = hits.length > 0 || malformed;
  for (const rule of HARD_REJECT) {
    if ((!rule.onlyWithoutAmount || !hasAmount) && rule.re.test(text)) {
      return { ...b, verdict: 'ignored', reason: rule.code, message: rule.message };
    }
  }

  const masked = maskAmounts(text);
  const hasSuccess = SUCCESS.test(masked);
  const isPromo = PROMO.test(text);
  const isBill = BILL_REMINDER.test(text);
  const PROMO_OUT = { ...b, verdict: 'ignored' as const, reason: 'promo', message: 'Promo atau iklan, bukan transaksi.' };
  const BILL_OUT = { ...b, verdict: 'ignored' as const, reason: 'bill_reminder', message: 'Pengingat tagihan, belum ada uang berpindah.' };
  if (!hasAmount) {
    if (isPromo) return PROMO_OUT;
    if (isBill) return BILL_OUT;
    return { ...b, verdict: 'ignored', reason: 'no_amount', message: 'Tidak ada nominal rupiah.' };
  }

  const decision = decideAmount(hits, malformed);
  const isMerchantApp = Boolean(provider?.merchantPackages?.includes(input.packageName));
  const isTopup = TOPUP.test(masked);
  const buysGoods = isTopup && TOPUP_GOODS.test(masked);

  let expense = EXPENSE_HARD.some((re) => re.test(masked.replace(OWN_DEST, ' ')));
  let income = INCOME_HARD.some((re) => re.test(masked.replace(OWN_SOURCE, ' ')));
  if (isMerchantApp) {
    // Di aplikasi merchant, "pembayaran … diterima" adalah penjualan. Penarikan saldo tetap pengeluaran.
    const withdraw = /\b(?:tarik|penarikan|pencairan|refund ke)\b/i.test(masked);
    expense = withdraw;
    income = !withdraw && (income || /\b(?:pembayaran|transaksi|qris|diterima|masuk)\b/i.test(masked));
  } else if (buysGoods) {
    expense = true;
    income = false;
  } else if (isTopup && provider?.kind === 'bank') {
    expense = true;
  } else if (
    isTopup && provider?.kind === 'ewallet' &&
    !/\b(?:ke|kepada)\s+(?!saldo|akun(?:mu| kamu| anda)|go-?pay|ovo|dana|shopee)/i.test(masked)
  ) {
    expense = false;
    income = true;
  } else if (/\bpembayaran\b[^.]{0,60}\b(?:telah |sudah )?diterima oleh\b/i.test(masked)) {
    income = false; // "Pembayaran Rp… telah diterima oleh Toko X" = uang keluar
  }

  const direction: Direction | null = expense !== income ? (expense ? 'expense' : 'income') : null;

  const rules = provider
    ? [...(SPECIFIC[provider.key] ?? []), ...(provider.kind === 'ewallet' ? EWALLET_COMMON : BANK_COMMON)]
    : [];
  const hit = direction
    ? rules.find(
        (r) =>
          r.direction === direction &&
          (!r.only || (r.only === 'merchant') === isMerchantApp) &&
          r.re.test(masked),
      )
    : undefined;

  let kind: TxKind = hit?.kind ?? 'other';
  if (/\b(?:refund|pengembalian dana|dikembalikan)\b/i.test(text)) kind = 'refund';
  else if (/\b(?:gaji|payroll)\b/i.test(text) && direction === 'income') kind = 'salary';
  else if (kind === 'topup' && buysGoods) kind = 'purchase';

  const result: ParsedNotification = {
    ...b,
    verdict: 'review',
    reason: '',
    message: '',
    direction,
    kind,
    amount: decision.amount,
    fee: direction === 'expense' ? decision.fee : 0,
    counterparty: extractCounterparty(text, direction),
    refId: extractRefId(text),
    ruleId: hit && provider ? `${provider.key}:${hit.id}` : null,
    mentions: mentionedProviders(text, provider?.key),
  };

  // Promo & pengingat murni dibuang. Bila menempel pada bukti transaksi → ditinjau, supaya tidak ada yang hilang diam-diam.
  const looksLikeReceipt =
    Boolean(direction) && /\b(?:berhasil|sukses|telah|sudah|diterima|successful)\b/i.test(masked);
  if (isPromo && !(looksLikeReceipt && hit)) return PROMO_OUT;
  if (isBill && !(looksLikeReceipt && hit)) return BILL_OUT;
  if (decision.reason === 'none' && !looksLikeReceipt) {
    return { ...b, verdict: 'ignored', reason: 'no_tx_amount', message: 'Hanya info saldo atau poin, bukan transaksi.' };
  }
  if (!hasSuccess && !direction) {
    return { ...b, verdict: 'ignored', reason: 'not_transaction', message: 'Tidak ada penanda transaksi.' };
  }

  const review = (reason: string, message: string, confidence: 'medium' | 'low' = 'medium'): ParsedNotification => ({
    ...result, verdict: 'review', reason, message, confidence,
  });
  if (!provider) return review('unknown_provider', 'Aplikasi ini belum punya aturan baca khusus.', 'low');
  if (isPromo) return review('promo_mixed', 'Ada transaksi berhasil, tetapi teksnya bercampur promo.');
  if (isBill) return review('bill_mixed', 'Ada pembayaran berhasil, tetapi teksnya bercampur pengingat tagihan.');
  if (SCHEDULED.test(text)) return review('scheduled', 'Transaksi terjadwal: pastikan uangnya sudah benar-benar berpindah.');
  if (decision.reason === 'none') return review('amount_not_found', 'Transaksi berhasil, tetapi nominalnya belum jelas.', 'low');
  if (decision.reason === 'ambiguous') return review('ambiguous_amount', 'Ada beberapa nominal dan belum pasti mana yang benar.', 'low');
  if (!direction) return review('ambiguous_direction', 'Belum pasti uang masuk atau keluar.', 'low');
  if (kind === 'refund') return review('refund', 'Pengembalian dana: pastikan transaksi asalnya sudah tercatat.');
  if (!hit) return review('unknown_format', 'Format kalimat belum dikenali 100%.');
  if (!hasSuccess) return review('no_success_marker', 'Tidak ada penanda bahwa transaksi sudah berhasil.');

  return { ...result, verdict: 'transaction', reason: 'recognized', message: 'Format dikenali.', confidence: 'high' };
}
