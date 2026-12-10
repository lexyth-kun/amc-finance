/**
 * AMC plan & premium configuration.
 *
 * EARLY_ACCESS = true  -> masa percobaan: semua fitur Premium terbuka gratis untuk semua orang.
 * Set ke false saat Anda mulai menjual Lifetime (bayar sekali seumur hidup).
 */
export const EARLY_ACCESS = true;

export const LIFETIME_PRICE_IDR = 149_000; // placeholder, ubah sesuai keinginan

/** Batas paket Free (mengikuti struktur paket gratis). */
export const FREE_LIMITS = {
  assets: 5,
  cards: 2,
  bills: 5,
  mortgages: 1,
  installments: 3,
  goals: 3,
  transactionsPerMonth: 20,
} as const;

export type LimitKey = keyof typeof FREE_LIMITS;

export const LIMIT_LABEL: Record<LimitKey, string> = {
  assets: 'aset',
  cards: 'kartu & limit kredit',
  bills: 'tagihan',
  mortgages: 'KPR',
  installments: 'cicilan',
  goals: 'target',
  transactionsPerMonth: 'transaksi per bulan',
};

export const PREMIUM_FEATURES = [
  { title: 'Backup & sinkron antar perangkat', desc: 'Data aman dan sama di HP, laptop, dan web.' },
  { title: 'Berbagi dengan pasangan', desc: 'Kelola kartu, tagihan, dan kekayaan bersama.' },
  { title: 'Desain kartu & foto kartu sendiri', desc: 'Tampilkan kartu sesuai aslinya.' },
  { title: 'Ubah kategori', desc: 'Buat dan atur kategori sesuai kebiasaan Anda.' },
  { title: 'Harga otomatis', desc: 'Saham, reksa dana, kripto, dan emas ter-update otomatis.' },
  { title: 'Otomasi & widget', desc: 'Tempel SMS/notifikasi bank, scan struk, widget layar utama.' },
  { title: 'Forecast & Payoff Plan', desc: 'Lihat titik terendah saldo dan kapan bebas utang.' },
  { title: '14 tile tambahan di Ringkasan', desc: 'Anggaran, arus uang, kekayaan bersih, portofolio, dll.' },
  { title: 'Tanpa batas', desc: 'Kartu, aset, tagihan, target, dan transaksi tanpa batas.' },
];
