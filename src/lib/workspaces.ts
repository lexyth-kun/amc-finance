import { categoriesFor } from './finance.ts';
import type { Classification } from './notif/routing.ts';
import type {
  Asset,
  Bill,
  Card,
  Category,
  Goal,
  Installment,
  Mortgage,
  MonthBudget,
  PersonLoan,
  Transaction,
} from './types.ts';

export type Kind = 'personal' | 'business' | 'freelance' | 'shared';
export interface Space {
  id: string;
  name: string;
  icon: string;
  kind: Kind;
  archived?: boolean;
}
export interface Ledger {
  rules?: Classification[];
  cards: Card[];
  transactions: Transaction[];
  categories: Category[];
  bills: Bill[];
  assets: Asset[];
  goals: Goal[];
  mortgages: Mortgage[];
  installments: Installment[];
  loans: PersonLoan[];
  budgets: Record<string, MonthBudget>;
}
export interface Book extends Space, Ledger {}
export interface WorkspaceState extends Ledger {
  active: Space;
  others: Book[];
}
export const personal: Space = { id: 'personal', name: 'Personal', icon: '🏠', kind: 'personal' };
export const shared: Space = { id: 'shared', name: 'Bersama', icon: '🤝', kind: 'shared' };
export const defaults: Space[] = [
  { id: 'amc', name: 'AMC Business', icon: '🏪', kind: 'business' },
  { id: 'freelance', name: 'Freelancer', icon: '💼', kind: 'freelance' },
];

export function ledger(s: Ledger): Ledger {
  const { cards, transactions, categories, bills, assets, goals, mortgages, installments, loans, budgets } = s;
  return {
    rules: s.rules ?? [],
    cards,
    transactions,
    categories,
    bills,
    assets,
    goals,
    mortgages,
    installments,
    loans,
    budgets,
  };
}
export function info({ id, name, icon, kind, archived }: Space): Space {
  return { id, name, icon, kind, archived };
}
export function blank(meta: Space, categories: Category[]): Book {
  return {
    ...meta,
    cards: [],
    transactions: [],
    categories: categoriesFor(meta.kind, categories),
    bills: [],
    assets: [],
    goals: [],
    mortgages: [],
    installments: [],
    loans: [],
    budgets: {},
  };
}
export function books(s: WorkspaceState): Book[] {
  return [{ ...s.active, ...ledger(s) }, ...s.others];
}
export function project(all: Book[], id: string): WorkspaceState {
  const a = all.find((b) => b.id === id && !b.archived) ?? all.find((b) => !b.archived)!;
  return { ...ledger(a), active: info(a), others: all.filter((b) => b.id !== a.id) };
}
// Keep the legacy root stable on every device, independent of the visible workspace.
export function pack(s: WorkspaceState) {
  const all = books(s);
  const root = all.find((b) => b.id === 'personal') ?? all[0];
  return {
    ...ledger(root),
    space: info(root),
    spaces: all.filter((b) => b !== root).sort((a, b) => a.id.localeCompare(b.id)),
  };
}

export type Packed = Partial<Ledger> & { space?: Space; spaces?: Book[] };
export function unpack(data: Packed, categories: Category[], id = 'personal') {
  const meta = data.space ?? personal;
  const root = {
    ...blank(meta, categories),
    ...Object.fromEntries(Object.entries(ledger(data as Ledger)).filter(([, v]) => v != null)),
  };
  const rest = meta.id === 'shared' ? [] : (data.spaces?.slice() ?? defaults.map((m) => blank(m, categories)));
  if (meta.id !== 'shared' && rest.length === 1 && rest[0].id === 'shared')
    rest.push(...defaults.map((m) => blank(m, categories)));
  return project(
    [root, ...rest].map((b) => (b.id === 'shared' && !b.categories?.length ? { ...b, categories } : b)),
    id,
  );
}

export function moveEntry(s: WorkspaceState, id: string, destination: string, patch: Partial<Transaction>) {
  const tx = s.transactions.find((t) => t.id === id);
  const target = s.others.find((b) => b.id === destination && !b.archived);
  if (!target || !tx || tx.transferId || target.transactions.some((t) => t.id === id)) return null;
  if (patch.cardId && !target.cards.some((c) => c.id === patch.cardId)) return null;
  const next = { ...tx, ...patch, id, cardId: patch.cardId ?? null, categoryId: patch.categoryId ?? '' };
  return project(
    books(s).map((b) =>
      b.id === target.id
        ? { ...b, transactions: [...b.transactions, next] }
        : b.id === s.active.id
          ? { ...b, transactions: b.transactions.filter((t) => t.id !== id) }
          : b,
    ),
    s.active.id,
  );
}

// Move the opening balance and its dependent rows together. Never copy a wallet
// or automatically publish historical transactions into a partner ledger.
export function moveWallet(s: WorkspaceState & { sharedPersonal?: boolean }, cardId: string, destination: string) {
  const target = s.others.find((b) => b.id === destination && !b.archived);
  const card = s.cards.find((c) => c.id === cardId);
  if (
    !card ||
    !target ||
    target.id === 'shared' ||
    (target.id === 'personal' && s.sharedPersonal) ||
    s.active.id === 'shared' ||
    (s.active.id === 'personal' && s.sharedPersonal)
  )
    return null;
  if (target.cards.some((c) => c.id === cardId)) return null;
  const moves = s.transactions.filter((t) => t.cardId === cardId);
  const rules = s.rules?.filter((r) => r.cardId === cardId) ?? [];
  const linked = s.installments.filter((i) => i.cardId === cardId);
  if (moves.some((t) => target.transactions.some((x) => t.id === x.id))) return null;
  const needed = new Set([...moves.map((t) => t.categoryId), ...rules.flatMap((r) => [r.fromCategory, r.toCategory])]);
  const categories = s.categories.filter((c) => needed.has(c.id) && !target.categories.some((x) => x.id === c.id));
  return project(
    books(s).map((b) => {
      if (b.id === target.id)
        return {
          ...b,
          cards: [...b.cards, card],
          transactions: [...b.transactions, ...moves],
          categories: [...b.categories, ...categories],
          installments: [...b.installments, ...linked],
          rules: [...(b.rules ?? []), ...rules],
        };
      if (b.id !== s.active.id) return b;
      return {
        ...b,
        cards: b.cards.filter((c) => c.id !== cardId),
        transactions: b.transactions.filter((t) => t.cardId !== cardId),
        installments: b.installments.filter((i) => i.cardId !== cardId),
        rules: b.rules?.filter((r) => r.cardId !== cardId),
      };
    }),
    s.active.id,
  );
}
