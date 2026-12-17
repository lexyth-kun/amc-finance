import { PROVIDERS } from './notif/providers.ts';
import type { Card, Transaction, TxSource } from './types';

export interface WalletBrand { color: string; short: string; kind: 'bank' | 'ewallet' | 'cash' | 'credit' }

const EXTRA: { match: RegExp; color: string; short: string; kind: WalletBrand['kind'] }[] = [
  { match: /\bbni\b|wondr/i, color: '#e55300', short: 'BNI', kind: 'bank' },
  { match: /\bbsi\b/i, color: '#00857c', short: 'BSI', kind: 'bank' },
  { match: /cimb|octo/i, color: '#a3131b', short: 'CIMB', kind: 'bank' },
  { match: /permata/i, color: '#00734a', short: 'PMT', kind: 'bank' },
  { match: /jenius|btpn/i, color: '#00789d', short: 'JNS', kind: 'bank' },
  { match: /linkaja/i, color: '#d5121d', short: 'LA', kind: 'ewallet' },
];

/** Teks putih atau gelap, mana yang lebih terbaca di atas warna merek. */
export function onBrand(hex: string): string {
  const lum = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  return 1.05 / (lum + 0.05) >= 4.5 ? '#ffffff' : '#0b1724';
}

/** Warna & singkatan lencana dompet. Hanya inisial, tanpa logo bank. */
export function walletBrand(c: Pick<Card, 'bank' | 'name' | 'type'>): WalletBrand {
  const label = `${c.bank} ${c.name}`;
  if (c.type === 'cash') return { color: '#15803d', short: 'Rp', kind: 'cash' };
  const credit = c.type !== 'debit';
  const p = PROVIDERS.find((x) => x.match.test(label));
  if (p) return { color: p.color, short: p.short, kind: credit ? 'credit' : p.kind };
  const e = EXTRA.find((x) => x.match.test(label));
  if (e) return { color: e.color, short: e.short, kind: credit ? 'credit' : e.kind };
  const initials = (c.bank || c.name || '?').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return { color: '#0369a1', short: initials || '?', kind: credit ? 'credit' : 'bank' };
}

export const SOURCE_LABEL: Record<TxSource, string> = { auto: 'Auto', manual: 'Manual', chat: 'Chat', scan: 'Scan', import: 'Impor' };

/** Asal transaksi; data lama dikenali dari tag yang dulu dipakai. */
export function txSource(t: Pick<Transaction, 'source' | 'tags'>): TxSource {
  if (t.source) return t.source;
  if (t.tags.includes('chat')) return 'chat';
  if (t.tags.includes('struk')) return 'scan';
  if (t.tags.includes('impor-csv')) return 'import';
  return 'manual';
}

/** Jam catat "14.05" bila transaksi dicatat pada hari yang sama dengan tanggalnya; selain itu kosong. */
export function txTime(t: Pick<Transaction, 'date' | 'createdAt'>): string {
  const d = new Date(t.createdAt);
  if (Number.isNaN(d.getTime())) return '';
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return local === t.date ? `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}` : '';
}

/** Terbaru dulu: tanggal transaksi, lalu waktu catat. */
export const byNewest = (a: Transaction, b: Transaction) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
