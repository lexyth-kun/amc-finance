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
} from './types';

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
    categories,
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
    [root, ...rest].map((b) => (b.id === 'shared' && !b.categories.length ? { ...b, categories } : b)),
    id,
  );
}
