import { PROVIDERS, providerByKey } from './notif/providers.ts';
import type { Card, Transaction, TxSource } from './types';

export interface WalletBrand {
  color: string;
  short: string;
  kind: 'bank' | 'ewallet' | 'cash' | 'credit';
  /** Path ke logo resmi bank/e-wallet di `public/bank-logos/`. */
  logo?: string;
}

/** Peta logo resmi untuk setiap provider bawaan Auto-Catat Notifikasi. */
export const PROVIDER_LOGOS: Record<string, string> = {
  jago: '/bank-logos/jago.webp',
  seabank: '/bank-logos/seabank.webp',
  bca: '/bank-logos/bca.webp',
  blu: '/bank-logos/blu.webp',
  bri: '/bank-logos/bri.webp',
  mandiri: '/bank-logos/mandiri.webp',
  superbank: '/bank-logos/superbank.webp',
  qita: '/bank-logos/qita.webp',
  gopay: '/bank-logos/gopay.webp',
  ovo: '/bank-logos/ovo.webp',
  shopeepay: '/bank-logos/shopeepay.webp',
  dana: '/bank-logos/dana.webp',
};

interface ExtraBrand {
  match: RegExp;
  color: string;
  short: string;
  kind: WalletBrand['kind'];
  logo: string;
}

/** Sub-merek spesifik yang harus dicocokkan sebelum bank induknya (BCA/BNI). */
const SPECIFIC_SUBBRANDS: ExtraBrand[] = [
  { match: /\bmy\s?bca\b/i, color: '#0060af', short: 'BCA', kind: 'bank', logo: '/bank-logos/mybca.webp' },
  { match: /\bwondr\b/i, color: '#e55300', short: 'BNI', kind: 'bank', logo: '/bank-logos/wondr.webp' },
];

const EXTRA: ExtraBrand[] = [
  { match: /\bbni\b/i, color: '#e55300', short: 'BNI', kind: 'bank', logo: '/bank-logos/bni.webp' },
  { match: /\bbsi\b|bank syariah indonesia/i, color: '#00857c', short: 'BSI', kind: 'bank', logo: '/bank-logos/bsi.webp' },
  { match: /cimb|octo/i, color: '#a3131b', short: 'CIMB', kind: 'bank', logo: '/bank-logos/cimb.webp' },
  { match: /permata/i, color: '#00734a', short: 'PMT', kind: 'bank', logo: '/bank-logos/permata.webp' },
  { match: /jenius|btpn/i, color: '#00789d', short: 'JNS', kind: 'bank', logo: '/bank-logos/jenius.webp' },
  { match: /linkaja/i, color: '#d5121d', short: 'LA', kind: 'ewallet', logo: '/bank-logos/linkaja.webp' },
  { match: /danamon/i, color: '#f37021', short: 'DNM', kind: 'bank', logo: '/bank-logos/danamon.webp' },
  { match: /\bmega\b/i, color: '#f59e0b', short: 'MGA', kind: 'bank', logo: '/bank-logos/mega.webp' },
  { match: /maybank/i, color: '#ffc600', short: 'MYB', kind: 'bank', logo: '/bank-logos/maybank.webp' },
  { match: /\buob\b/i, color: '#00377b', short: 'UOB', kind: 'bank', logo: '/bank-logos/uob.webp' },
  { match: /\bdbs\b|digibank/i, color: '#d71920', short: 'DBS', kind: 'bank', logo: '/bank-logos/dbs.webp' },
  { match: /\bocbc\b/i, color: '#ed1c24', short: 'OCBC', kind: 'bank', logo: '/bank-logos/ocbc.webp' },
  { match: /\bhsbc\b/i, color: '#db0011', short: 'HSBC', kind: 'bank', logo: '/bank-logos/hsbc.webp' },
  { match: /standard chartered|stanchart/i, color: '#0072aa', short: 'SC', kind: 'bank', logo: '/bank-logos/stanchart.webp' },
  // Penerbit kartu global: ditaruh di bawah bank Indonesia agar co-brand seperti "BCA American Express" tetap berlogo BCA.
  { match: /american express|\bamex\b/i, color: '#006fcf', short: 'AMEX', kind: 'bank', logo: '/bank-logos/amex.webp' },
  { match: /\bchase\b/i, color: '#117aca', short: 'CHS', kind: 'bank', logo: '/bank-logos/chase.webp' },
  { match: /\bciti(bank)?\b/i, color: '#003b70', short: 'CITI', kind: 'bank', logo: '/bank-logos/citi.webp' },
  { match: /\brevolut\b/i, color: '#111827', short: 'REV', kind: 'bank', logo: '/bank-logos/revolut.webp' },
];

/** Teks putih atau gelap, mana yang lebih terbaca di atas warna merek. */
export function onBrand(hex: string): string {
  const lum = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  return 1.05 / (lum + 0.05) >= 4.5 ? '#ffffff' : '#0b1724';
}

/** Urutan pencarian provider: sub-merek lebih spesifik (blu, qita) dicek sebelum induknya (bca, bri). */
const PROVIDERS_BY_SPECIFICITY = [
  ...PROVIDERS.filter((p) => p.key === 'blu' || p.key === 'qita'),
  ...PROVIDERS.filter((p) => p.key !== 'blu' && p.key !== 'qita'),
];

function matchLabelBrand(label: string): ExtraBrand | undefined {
  const sub = SPECIFIC_SUBBRANDS.find((x) => x.match.test(label));
  if (sub) return sub;
  const prov = PROVIDERS_BY_SPECIFICITY.find((x) => x.match.test(label));
  if (prov) return { match: prov.match, color: prov.color, short: prov.short, kind: prov.kind, logo: PROVIDER_LOGOS[prov.key] };
  return EXTRA.find((x) => x.match.test(label));
}

/** Identitas & logo resmi untuk provider Auto-Catat (termasuk aplikasi tambahan bila cocok nama bank). */
export function providerBrand(providerKey: string, displayName = ''): WalletBrand {
  const p = providerByKey(providerKey);
  if (p) return { color: p.color, short: p.short, kind: p.kind, logo: PROVIDER_LOGOS[p.key] };
  const matched = matchLabelBrand(`${providerKey.replace(/^custom-/, '')} ${displayName}`);
  if (matched) return { color: matched.color, short: matched.short, kind: matched.kind, logo: matched.logo };
  const short = (displayName || providerKey.replace(/^custom-/, '') || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || '?';
  return { color: '#475569', short, kind: 'bank' };
}

/** Identitas, warna, & logo resmi dompet/bank. */
export function walletBrand(c: Pick<Card, 'bank' | 'name' | 'type'>): WalletBrand {
  const label = `${c.bank} ${c.name}`;
  if (c.type === 'cash') return { color: '#15803d', short: 'Rp', kind: 'cash' };
  const credit = c.type !== 'debit';
  const matched = matchLabelBrand(label);
  if (matched) return { color: matched.color, short: matched.short, kind: credit ? 'credit' : matched.kind, logo: matched.logo };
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
