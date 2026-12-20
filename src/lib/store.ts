import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Card, Category, MonthBudget, Plan, Settings, Transaction } from './types';
import { books, project, unpack, blank, ledger, type WorkspaceState, type Space, type Packed } from './workspaces';
import { EARLY_ACCESS, FREE_LIMITS, type LimitKey } from './plan';
import { monthKey } from './format';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'food', name: 'Makan & Minum', kind: 'expense', color: '#f97316', icon: '🍜' },
  { id: 'groceries', name: 'Belanja Harian', kind: 'expense', color: '#22c55e', icon: '🛒' },
  { id: 'transport', name: 'Transportasi', kind: 'expense', color: '#0ea5e9', icon: '🚗' },
  { id: 'shopping', name: 'Belanja', kind: 'expense', color: '#a855f7', icon: '🛍️' },
  { id: 'bills', name: 'Tagihan', kind: 'expense', color: '#ef4444', icon: '🧾' },
  { id: 'entertainment', name: 'Hiburan', kind: 'expense', color: '#ec4899', icon: '🎬' },
  { id: 'health', name: 'Kesehatan', kind: 'expense', color: '#14b8a6', icon: '💊' },
  { id: 'education', name: 'Pendidikan', kind: 'expense', color: '#6366f1', icon: '📚' },
  { id: 'subscription', name: 'Langganan', kind: 'expense', color: '#0284c7', icon: '📺' },
  { id: 'other-exp', name: 'Lainnya', kind: 'expense', color: '#64748b', icon: '📦' },
  { id: 'salary', name: 'Gaji', kind: 'income', color: '#0ea5e9', icon: '💼' },
  { id: 'bonus', name: 'Bonus', kind: 'income', color: '#22c55e', icon: '🎁' },
  { id: 'business', name: 'Usaha', kind: 'income', color: '#f59e0b', icon: '🏪' },
  { id: 'other-inc', name: 'Lainnya', kind: 'income', color: '#64748b', icon: '💰' },
];

export const ALL_TILES = [
  'trend',
  'topCategory',
  'budget',
  'moneyFlow',
  'savingsRate',
  'forecast',
  'upcoming',
  'cardBills',
  'subscriptions',
  'netWorth',
  'cashDebit',
  'portfolio',
  'goals',
  'rewards',
  'receivables',
  'debtPayoff',
] as const;
export type TileId = (typeof ALL_TILES)[number];

const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  accent: 'sky',
  currency: 'IDR',
  showSymbol: true,
  showDecimals: false,
  colorCode: true,
  startPage: '/overview',
  textSize: 'default',
  reduceMotion: false,
  sidebarCollapsed: false,
  hideAmounts: false,
  overviewTiles: [...ALL_TILES],
};

interface Data extends WorkspaceState {
  sharedPersonal?: boolean;
  partnerCursor?: number;
  settings: Settings;
  plan: Plan;
  /** Nomor urut Auto-Catat terakhir yang sudah diterapkan ke `transactions`. */
  autoCursor: number;
}

type Collection =
  'cards' | 'transactions' | 'categories' | 'bills' | 'assets' | 'goals' | 'mortgages' | 'installments' | 'loans';
type ItemOf<C extends Collection> = Data[C][number];

interface Actions {
  switchSpace: (id: string) => void;
  saveSpace: (meta: Space) => void;
  restore: (data: Partial<Data> & Packed) => void;
  add: <C extends Collection>(c: C, item: Omit<ItemOf<C>, 'id'> & { id?: string }) => string;
  update: <C extends Collection>(c: C, id: string, patch: Partial<ItemOf<C>>) => void;
  remove: (c: Collection, id: string) => void;
  setBudget: (month: string, b: MonthBudget) => void;
  setSettings: (patch: Partial<Settings>) => void;
  setPlan: (p: Plan) => void;
  importData: (d: Partial<Data>) => void;
  reset: () => void;
}

const initial: Data = {
  ...unpack({}, DEFAULT_CATEGORIES),
  settings: DEFAULT_SETTINGS,
  sharedPersonal: false,
  partnerCursor: 0,
  plan: { tier: 'free', purchasedAt: null },
  autoCursor: 0,
};

export const useStore = create<Data & Actions>()(
  persist(
    (set) => ({
      ...initial,
      switchSpace: (id) => set((s) => project(books(s), id)),
      saveSpace: (meta) =>
        set((s) => {
          const all = books(s);
          const existing = all.some((b) => b.id === meta.id);
          const next = existing
            ? all.map((b) => (b.id === meta.id ? { ...b, ...meta } : b))
            : [...all, blank(meta, DEFAULT_CATEGORIES)];
          return next.some((b) => !b.archived) ? project(next, existing ? s.active.id : meta.id) : s;
        }),
      restore: (data) =>
        set((s) => ({
          ...initial,
          ...unpack(data, DEFAULT_CATEGORIES, s.active.id),
          settings: { ...DEFAULT_SETTINGS, ...data.settings },
          plan: data.plan ?? initial.plan,
          autoCursor: data.autoCursor ?? 0,
          partnerCursor: data.partnerCursor ?? 0,
          sharedPersonal: data.sharedPersonal ?? false,
        })),
      add: (c, item) => {
        const id = item.id ?? uid();
        set((s) => ({ [c]: [...(s[c] as unknown[]), { ...item, id }] }) as Partial<Data>);
        return id;
      },
      update: (c, id, patch) =>
        set(
          (s) => ({ [c]: (s[c] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }) as Partial<Data>,
        ),
      remove: (c, id) =>
        set((s) => {
          // Pindah saldo terdiri dari beberapa baris yang saling mengimbangi: hapus semuanya sekaligus.
          const group = c === 'transactions' ? s.transactions.find((t) => t.id === id)?.transferId : undefined;
          if (group)
            return project(
              books(s).map((b) => ({ ...b, transactions: b.transactions.filter((t) => t.transferId !== group) })),
              s.active.id,
            );
          return { [c]: (s[c] as { id: string }[]).filter((x) => x.id !== id) } as Partial<Data>;
        }),
      setBudget: (month, b) => set((s) => ({ budgets: { ...s.budgets, [month]: b } })),
      setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setPlan: (plan) => set({ plan }),
      importData: (d) => set((s) => ({ ...s, ...d, settings: { ...s.settings, ...(d.settings ?? {}) } })),
      reset: () =>
        set((s) => {
          const groups = new Set(s.transactions.flatMap((t) => (t.transferId ? [t.transferId] : [])));
          return {
            ...ledger(blank(s.active, DEFAULT_CATEGORIES)),
            others: s.others.map((b) => ({
              ...b,
              transactions: b.transactions.filter((t) => !t.transferId || !groups.has(t.transferId)),
            })),
          };
        }),
    }),
    { name: 'amc-data-v1' },
  ),
);

/* ---------------- Selectors / helpers ---------------- */

export const useIsPremium = () => useStore((s) => EARLY_ACCESS || s.plan.tier === 'lifetime');

export function countFor(key: LimitKey, s: Data): number {
  switch (key) {
    case 'assets':
      return s.assets.length;
    case 'cards':
      return s.cards.filter((c) => c.type !== 'cash').length;
    case 'bills':
      return s.bills.length;
    case 'mortgages':
      return s.mortgages.length;
    case 'installments':
      return s.installments.length;
    case 'goals':
      return s.goals.length;
    case 'transactionsPerMonth': {
      const m = monthKey(new Date());
      return s.transactions.filter((t) => t.date.startsWith(m)).length;
    }
  }
}

export function canAdd(key: LimitKey): boolean {
  const s = useStore.getState();
  if (EARLY_ACCESS || s.plan.tier === 'lifetime') return true;
  return countFor(key, s) < FREE_LIMITS[key];
}

/** Used limit of a credit-like card = starting used + expenses charged - payments (income) to it. */
export function cardUsed(card: Card, txs: Transaction[]): number {
  let used = card.startingUsed;
  for (const t of txs) {
    if (t.cardId !== card.id || t.pending) continue;
    used += t.type === 'expense' ? t.amount + (t.adminFee || 0) : -t.amount;
  }
  return Math.max(0, used);
}

export function cardBalance(card: Card, txs: Transaction[]): number {
  let bal = card.startingBalance;
  for (const t of txs) {
    if (t.cardId !== card.id || t.pending) continue;
    bal += t.type === 'income' ? t.amount : -(t.amount + (t.adminFee || 0));
  }
  return bal;
}

export const isCreditLike = (c: Card) => c.type === 'credit' || c.type === 'paylater' || c.type === 'loan';

export function netWorth(s: Pick<Data, 'assets' | 'cards' | 'transactions' | 'mortgages' | 'installments' | 'loans'>) {
  const liquidCats = ['cash', 'savings'];
  let liquid = 0,
    nonLiquid = 0,
    liabilities = 0;
  for (const a of s.assets) liquidCats.includes(a.category) ? (liquid += a.value) : (nonLiquid += a.value);
  for (const c of s.cards) {
    if (isCreditLike(c)) liabilities += cardUsed(c, s.transactions);
    else liquid += cardBalance(c, s.transactions);
  }
  for (const m of s.mortgages) liabilities += m.remaining;
  for (const i of s.installments) liabilities += Math.max(0, (i.months - i.paidMonths) * i.perMonth);
  for (const l of s.loans) {
    const owed = Math.max(0, l.amount - l.repaid);
    if (l.kind === 'receivable') nonLiquid += owed;
    else if (l.countInNetWorth) liabilities += owed;
  }
  return { liquid, nonLiquid, liabilities, total: liquid + nonLiquid - liabilities };
}
