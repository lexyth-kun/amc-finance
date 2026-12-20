import {jakartaDate} from './finance';
import { useStore } from './store';

export const pad = (n: number) => String(n).padStart(2, '0');
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const dateKey = (d: Date) => `${monthKey(d)}-${pad(d.getDate())}`;
export const todayKey = () => jakartaDate();

export const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_ID[m - 1]} ${y}`;
}
export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}
export function daysInMonth(key: string) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
export function dayLabel(dk: string) {
  const d = new Date(dk + 'T00:00:00');
  return `${DAYS_ID[d.getDay()]}, ${d.getDate()} ${MONTHS_ID[d.getMonth()]}`;
}

const SYMBOLS: Record<string, string> = { IDR: 'Rp', USD: '$', SGD: 'S$', EUR: '€', GBP: '£', JPY: '¥', MYR: 'RM' };
export const CURRENCIES = Object.keys(SYMBOLS);

export function formatMoney(n: number, opts: { currency?: string; symbol?: boolean; decimals?: boolean; sign?: boolean } = {}) {
  const s = useStore.getState().settings;
  const currency = opts.currency ?? s.currency;
  const showSym = opts.symbol ?? s.showSymbol;
  const dec = opts.decimals ?? s.showDecimals;
  if (s.hideAmounts) return '••••••';
  const abs = Math.abs(n);
  const num = abs.toLocaleString('id-ID', { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 });
  const sign = n < 0 ? '−' : opts.sign && n > 0 ? '+' : '';
  return `${sign}${showSym ? (SYMBOLS[currency] ?? currency + ' ') : ''}${num}`;
}

/** Hook version so components re-render on settings change. */
export function useMoney() {
  useStore((s) => s.settings); // subscribe
  return formatMoney;
}

export function parseAmount(s: string) {
  const n = Number(s.replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
}
export const formatInput = (n: number) => (n ? n.toLocaleString('id-ID') : '');
