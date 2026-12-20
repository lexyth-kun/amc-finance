import type { Book, Kind } from './workspaces.ts';
import type { Category, Transaction } from './types.ts';

const business = {
  sales: 'Penjualan produk',
  stock: 'Pembelian stok atau modal produk',
  hosting: 'Hosting dan server',
  domain: 'Domain dan infrastruktur',
  marketing: 'Marketing',
  software: 'Software dan tools',
  admin: 'Biaya admin',
  operations: 'Operasional',
  refund: 'Refund',
  capital: 'Setoran modal owner',
  draw: 'Penarikan owner',
  deposit: 'Deposit pelanggan',
  internal: 'Transfer internal',
};
const freelance = {
  design: 'Pendapatan desain',
  web: 'Pendapatan web development',
  services: 'Pendapatan jasa lainnya',
  project: 'Biaya proyek',
  software: 'Software dan tools',
  transport: 'Transportasi',
  communication: 'Komunikasi',
  operations: 'Operasional',
};
const revenue = ['sales', 'design', 'web', 'services'];
export function categoriesFor(kind: Kind, personal: Category[]): Category[] {
  if (kind === 'personal' || kind === 'shared') return personal;
  const items = {
    ...(kind === 'business' ? business : freelance),
    'other-inc': 'Belum diklasifikasi',
    'other-exp': 'Belum diklasifikasi',
  };
  return Object.entries(items).map(([id, name]) => {
    const income = [...revenue, 'capital', 'deposit', 'other-inc'].includes(id);
    return {
      id,
      name,
      kind: income ? 'income' : 'expense',
      color: income ? '#059669' : '#0284c7',
      icon: income ? '↙' : '↗',
    };
  });
}

export const jakartaDate = (date = new Date()) => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10);
export type Period = 'day' | 'week' | 'month' | 'year' | 'custom';
export type Group = 'day' | 'week' | 'month';
export type Range = { from: string; to: string };
function monday(key: string) {
  const date = new Date(key + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
export function range(period: Period, custom: Range, today = jakartaDate()): Range {
  if (period === 'custom') return custom;
  const from =
    period === 'year'
      ? today.slice(0, 4) + '-01-01'
      : period === 'month'
        ? today.slice(0, 7) + '-01'
        : period === 'week'
          ? monday(today)
          : today;
  return { from, to: today };
}
const cost = (t: Transaction) => t.amount + (t.type === 'expense' ? t.adminFee || 0 : 0);
const delta = (t: Transaction) => (t.type === 'income' ? t.amount : -cost(t));
const principal = (t: Transaction) => t.transferRole === 'in' || t.transferRole === 'out';
export function cashBalance(book: Book) {
  const cash = book.cards.filter((c) => c.type === 'cash' || c.type === 'debit');
  const ids = new Set(cash.map((c) => c.id));
  return (
    cash.reduce((n, c) => n + c.startingBalance, 0) +
    book.transactions.reduce((n, t) => n + (!t.pending && (!t.cardId || ids.has(t.cardId)) ? delta(t) : 0), 0)
  );
}

export function report(all: Book[], scope: string, period: Range, group: Group) {
  const selected = all.filter((b) => scope === 'all' || b.id === scope);
  const balance = selected.reduce((sum, b) => sum + cashBalance(b), 0);
  const transfers = new Map<string, Set<string>>();
  for (const b of all)
    for (const t of b.transactions) {
      if (!t.transferId || !principal(t)) continue;
      if (!transfers.has(t.transferId)) transfers.set(t.transferId, new Set());
      transfers.get(t.transferId)!.add(b.id);
    }
  const rows = selected
    .flatMap((book) => {
      const cards = new Map(book.cards.map((c) => [c.id, c]));
      const categories = new Map(book.categories.map((c) => [c.id, c]));
      return book.transactions
        .filter((t) => t.date >= period.from && t.date <= period.to)
        .map((t) => {
          const card = t.cardId ? cards.get(t.cardId) : null;
          const category = principal(t)
            ? 'Transfer internal'
            : t.transferRole === 'fee'
              ? 'Biaya admin'
              : (categories.get(t.categoryId)?.name ?? 'Belum diklasifikasi');
          const cross = !!t.transferId && (transfers.get(t.transferId)?.size ?? 0) > 1;
          const included =
            !t.pending &&
            (!t.cardId || card?.type === 'cash' || card?.type === 'debit') &&
            (principal(t) ? cross && scope !== 'all' : !t.exclude || t.test);
          return {
            book: book.name,
            spaceId: book.id,
            category,
            card: card?.name || card?.bank || 'Tanpa dompet',
            t,
            flow: included ? delta(t) : 0,
          };
        });
    })
    .sort((a, b) => b.t.date.localeCompare(a.t.date) || b.t.createdAt.localeCompare(a.t.createdAt));
  const totals = {
    income: 0,
    expense: 0,
    sales: 0,
    stock: 0,
    operations: 0,
    refund: 0,
    capital: 0,
    draw: 0,
    deposit: 0,
    tests: 0,
    unknown: 0,
  };
  const byPeriod = new Map<string, { income: number; expense: number }>();
  const categories = new Map<string, number>();
  const expenses = new Map<string, number>();
  function add(map: Map<string, number>, key: string, n: number) {
    map.set(key, (map.get(key) ?? 0) + n);
  }
  for (const { t, category, flow } of rows) {
    if (!flow) continue;
    const key = group === 'day' ? t.date : group === 'week' ? monday(t.date) : t.date.slice(0, 7);
    const bucket = byPeriod.get(key) ?? { income: 0, expense: 0 };
    const value = Math.abs(flow);
    totals[t.type] += value;
    bucket[t.type] += value;
    byPeriod.set(key, bucket);
    const fee = t.type === 'expense' ? t.adminFee || 0 : 0;
    add(categories, category, flow + fee);
    if (flow < 0) add(expenses, category, t.amount);
    if (fee) {
      add(categories, 'Biaya admin', -fee);
      add(expenses, 'Biaya admin', fee);
      totals.operations += fee;
    }
    if (principal(t)) continue;
    if (t.test) {
      totals.tests += flow;
      continue;
    }
    const id = t.categoryId;
    if (t.transferRole === 'fee') totals.operations += t.amount;
    else if (category === 'Belum diklasifikasi' || id === 'other-inc' || id === 'other-exp') totals.unknown++;
    else if (id === 'stock' || id === 'refund' || id === 'capital' || id === 'draw' || id === 'deposit')
      totals[id] += t.amount;
    else if (t.type === 'income' && revenue.includes(id)) totals.sales += t.amount;
    else if (t.type === 'expense') totals.operations += t.amount;
  }
  return {
    rows,
    totals,
    balance,
    net: totals.income - totals.expense,
    series: [...byPeriod].reverse(),
    categories: [...categories],
    expenses: [...expenses].sort((a, b) => b[1] - a[1]),
  };
}
function quote(value: string | number) {
  if (typeof value === 'number') return String(value);
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function csv(result: ReturnType<typeof report>) {
  return (
    '\uFEFF' +
    [
      [
        'Tanggal',
        'Ruang',
        'Rekening',
        'Jenis',
        'Kategori',
        'Nominal',
        'Admin',
        'Arus kas',
        'Catatan',
        'Uji',
        'Pending',
        'ID transfer',
        'ID transaksi',
      ],
      ...result.rows.map(({ book, card, category, t, flow }) => [
        t.date,
        book,
        card,
        t.type,
        category,
        t.amount,
        t.adminFee || 0,
        flow,
        t.note,
        t.test ? 'Ya' : '',
        t.pending ? 'Ya' : '',
        t.transferId ?? '',
        t.id,
      ]),
    ]
      .map((row) => row.map(quote).join(','))
      .join('\r\n')
  );
}
