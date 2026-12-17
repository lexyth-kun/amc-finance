/**
 * Daftar bank & e-wallet yang dikenal Auto-Catat Notifikasi.
 *
 * Modul ini murni (tanpa DOM / React) karena dipakai bersama oleh Pages Functions,
 * halaman web, simulator, dan unit test.
 */

export type ProviderKind = 'bank' | 'ewallet';

export interface ProviderDef {
  /** Kunci aturan & `provider_family` untuk anti-ganda: semua paket di sini dianggap satu saldo. */
  key: string;
  name: string;
  kind: ProviderKind;
  packages: string[];
  /** Paket versi merchant: "pembayaran diterima" di sini berarti uang masuk. */
  merchantPackages?: string[];
  /** Kata untuk mencocokkan otomatis dengan dompet/kartu milik pengguna. */
  match: RegExp;
  /** Nama lain yang dipakai bank lain saat menyebut dompet ini sebagai tujuan / asal transfer. */
  alias: RegExp;
  color: string;
  short: string;
}

export const PROVIDERS: ProviderDef[] = [
  {
    key: 'jago', name: 'Bank Jago', kind: 'bank', packages: ['com.jago.digitalBanking'],
    match: /jago/i, alias: /\b(bank )?jago\b/i, color: '#f5a623', short: 'JG',
  },
  {
    key: 'seabank', name: 'SeaBank', kind: 'bank', packages: ['id.co.bankbkemobile.digitalbank'],
    match: /sea ?bank/i, alias: /\bsea ?bank\b/i, color: '#ff6a00', short: 'SB',
  },
  {
    // myBCA & BCA mobile membaca rekening yang sama, jadi satu keluarga agar notif ganda tidak tercatat 2x.
    key: 'bca', name: 'BCA (myBCA / BCA mobile)', kind: 'bank', packages: ['com.bca.mybca.omni.android', 'com.bca'],
    match: /\bbca\b/i, alias: /\b(bca|bank central asia)\b/i, color: '#0060af', short: 'BCA',
  },
  {
    key: 'blu', name: 'blu by BCA Digital', kind: 'bank', packages: ['com.bcadigital.blu'],
    match: /\bblu/i, alias: /\b(blu|bca digital)\b/i, color: '#00a7e1', short: 'blu',
  },
  {
    key: 'bri', name: 'BRImo', kind: 'bank', packages: ['id.co.bri.brimo'],
    match: /\bbri(mo)?\b/i, alias: /\b(bri|brimo|bank rakyat indonesia)\b/i, color: '#00529c', short: 'BRI',
  },
  {
    key: 'mandiri', name: "Livin' by Mandiri", kind: 'bank', packages: ['id.bmri.livin'],
    match: /mandiri|livin/i, alias: /\b(mandiri|livin)\b/i, color: '#003d79', short: 'MDR',
  },
  {
    // ID di Play Store: id.co.bankfama.android (d/h Bank Fama). id.co.superbank.app tidak terdaftar, tetap diterima.
    key: 'superbank', name: 'Superbank', kind: 'bank', packages: ['id.co.bankfama.android', 'id.co.superbank.app'],
    match: /super ?bank/i, alias: /\bsuper ?bank\b/i, color: '#3f7d20', short: 'SPR',
  },
  {
    key: 'qita', name: 'Qita by BRI', kind: 'bank', packages: ['id.co.bri.brimons'],
    match: /qita/i, alias: /\bqita\b/i, color: '#1d4ed8', short: 'QT',
  },
  {
    key: 'gopay', name: 'GoPay / Gojek / GoPay Merchant', kind: 'ewallet',
    packages: ['com.gojek.gopay', 'com.gojek.app', 'com.gojek.gopaymerchant', 'com.gojek.resto', 'com.gojek.gobiz'],
    merchantPackages: ['com.gojek.gopaymerchant', 'com.gojek.resto', 'com.gojek.gobiz'],
    match: /go-?pay|gojek/i, alias: /\b(go-?pay|gojek)\b/i, color: '#00880f', short: 'GP',
  },
  {
    key: 'ovo', name: 'OVO', kind: 'ewallet', packages: ['ovo.id'],
    match: /\bovo\b/i, alias: /\bovo\b/i, color: '#4c2a86', short: 'OVO',
  },
  {
    key: 'shopeepay', name: 'ShopeePay / Shopee', kind: 'ewallet', packages: ['com.shopeepay.id', 'com.shopee.id'],
    match: /shopee/i, alias: /\bshopee ?pay\b/i, color: '#cf3d25', short: 'SP',
  },
  {
    key: 'dana', name: 'DANA', kind: 'ewallet', packages: ['id.dana'],
    // "dana" juga kata umum ("dana masuk"), jadi alias hanya untuk penulisan DANA / Dompet DANA.
    match: /\bdana\b/i, alias: /(?:\bDANA\b(?! (?:[Mm]asuk|MASUK|[Kk]eluar|KELUAR|[Aa]nda|ANDA|[Kk]amu|KAMU))|\b[Dd]ompet [Dd]ana\b)/, color: '#0f74c4', short: 'DN',
  },
];

const BY_KEY = new Map(PROVIDERS.map((p) => [p.key, p]));
const BY_PACKAGE = new Map(PROVIDERS.flatMap((p) => p.packages.map((pkg) => [pkg.toLowerCase(), p] as const)));

export const providerByKey = (key: string): ProviderDef | undefined => BY_KEY.get(key);
export const providerByPackage = (pkg: string): ProviderDef | undefined => BY_PACKAGE.get(pkg.trim().toLowerCase());

/** Nama paket Android yang sah, dipakai untuk memvalidasi paket kustom dari pengguna. */
export const isValidPackageName = (s: string) => /^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(s) && s.length <= 120;

/** Provider lain yang disebut di dalam teks (mis. notif Jago menyebut "ke GoPay"). */
export function mentionedProviders(text: string, exceptKey?: string): string[] {
  return PROVIDERS.filter((p) => p.key !== exceptKey && p.alias.test(text)).map((p) => p.key);
}
