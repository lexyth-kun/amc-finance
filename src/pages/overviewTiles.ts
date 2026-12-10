import type { TileId } from '../lib/store';

export type TileSection = 'month' | 'upcoming' | 'money';

export interface TileMeta {
  title: string;
  section: TileSection;
  bg: string;
  to: string;
  emptyHint: string;
}

export const SECTION_LABELS: Record<TileSection, string> = {
  month: 'Bulan ini',
  upcoming: 'Segera jatuh tempo',
  money: 'Uang Anda',
};

export const TILE_META: Record<TileId, TileMeta> = {
  trend: {
    title: 'Tren Pengeluaran',
    section: 'month',
    bg: 'var(--t-sky)',
    to: '/spending',
    emptyHint: 'Tambah transaksi untuk melihat grafik bulan ini.',
  },
  topCategory: {
    title: 'Kategori Terbesar',
    section: 'month',
    bg: 'var(--t-cyan)',
    to: '/spending',
    emptyHint: 'Kategori pengeluaran terbesar Anda tampil di sini.',
  },
  budget: {
    title: 'Anggaran',
    section: 'month',
    bg: 'var(--t-ice)',
    to: '/budget',
    emptyHint: 'Atur anggaran bulanan untuk melihat sisa aman per hari.',
  },
  moneyFlow: {
    title: 'Arus Uang & Surplus',
    section: 'month',
    bg: 'var(--t-mint)', // Hijau asli untuk Surplus
    to: '/spending/statistics',
    emptyHint: 'Perbandingan pemasukan, pengeluaran, dan surplus bulan ini.',
  },
  savingsRate: {
    title: 'Rasio Tabungan (Surplus)',
    section: 'month',
    bg: 'var(--t-mint)', // Hijau asli untuk Surplus
    to: '/spending/statistics',
    emptyHint: 'Catat pemasukan untuk menghitung persentase surplus.',
  },
  forecast: {
    title: 'Forecast Dompet',
    section: 'month',
    bg: 'var(--t-cyan)',
    to: '/forecast',
    emptyHint: 'Proyeksi titik saldo terendah 30 hari ke depan.',
  },
  upcoming: {
    title: 'Tagihan Mendatang',
    section: 'upcoming',
    bg: 'var(--t-rose)', // Merah asli untuk Tagihan
    to: '/bills',
    emptyHint: 'Semua tagihan rutin yang belum dibayar bulan ini.',
  },
  cardBills: {
    title: 'Tagihan Kartu',
    section: 'upcoming',
    bg: 'var(--t-rose)', // Merah asli untuk Tagihan
    to: '/credit-cards',
    emptyHint: 'Sisa limit dan tanggal jatuh tempo kartu kredit.',
  },
  subscriptions: {
    title: 'Tagihan Langganan',
    section: 'upcoming',
    bg: 'var(--t-rose)', // Merah asli untuk Tagihan
    to: '/spending/recurring',
    emptyHint: 'Pengeluaran & tagihan berulang setiap bulan.',
  },
  netWorth: {
    title: 'Kekayaan Bersih',
    section: 'money',
    bg: 'var(--t-sky)',
    to: '/net-worth',
    emptyHint: 'Total aset dikurangi seluruh utang & tagihan.',
  },
  cashDebit: {
    title: 'Tunai & Debit',
    section: 'money',
    bg: 'var(--t-cyan)',
    to: '/debit',
    emptyHint: 'Saldo likuid di rekening debit dan uang tunai.',
  },
  portfolio: {
    title: 'Portofolio',
    section: 'money',
    bg: 'var(--t-ice)',
    to: '/portfolio',
    emptyHint: 'Saham, kripto, emas, dan imbal hasil investasi.',
  },
  goals: {
    title: 'Target Tabungan',
    section: 'money',
    bg: 'var(--t-mint)', // Hijau untuk progres surplus tabungan
    to: '/goals',
    emptyHint: 'Progres dana darurat dan impian finansial Anda.',
  },
  rewards: {
    title: 'Poin & Biaya',
    section: 'money',
    bg: 'var(--t-sky)',
    to: '/rewards',
    emptyHint: 'Akumulasi poin reward dan biaya tahunan kartu.',
  },
  receivables: {
    title: 'Piutang',
    section: 'money',
    bg: 'var(--t-sand)', // Kuning asli untuk Piutang
    to: '/bills/receivables',
    emptyHint: 'Uang yang dipinjam orang lain dan belum kembali.',
  },
  debtPayoff: {
    title: 'Rencana Lunas Tagihan',
    section: 'money',
    bg: 'var(--t-rose)', // Merah asli untuk Utang/Tagihan
    to: '/bills/payoff',
    emptyHint: 'Estimasi bebas utang kartu, cicilan, dan KPR.',
  },
};
