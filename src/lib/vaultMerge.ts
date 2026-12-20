import { info, type Book, type Space } from './workspaces.ts';
/**
 * Penggabungan data aplikasi (vault) antar perangkat.
 *
 * `base` = isi terakhir yang diketahui sama di kedua sisi. Dengan itu "dihapus di sini" bisa dibedakan
 * dari "baru ditambahkan di sana". Tanpa base (login pertama dengan data lokal), tidak ada yang dihapus:
 * hasilnya gabungan keduanya.
 */

export const COLLECTIONS = [
  'cards',
  'transactions',
  'categories',
  'bills',
  'assets',
  'goals',
  'mortgages',
  'installments',
  'loans',
] as const;

export interface VaultData {
  rules?: Book['rules'];
  space?: Space;
  spaces?: Book[];
  sharedPersonal?: boolean;
  partnerCursor?: number;
  cards: unknown[];
  transactions: unknown[];
  categories: unknown[];
  bills: unknown[];
  assets: unknown[];
  goals: unknown[];
  mortgages: unknown[];
  installments: unknown[];
  loans: unknown[];
  budgets: Record<string, unknown>;
  settings: Record<string, unknown>;
  plan: Record<string, unknown>;
  /** Nomor urut Auto-Catat terakhir yang sudah diterapkan. */
  autoCursor: number;
}

type Item = { id: string };
type Maybe = Partial<VaultData> | null | undefined;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Aturan 3 arah untuk satu nilai. Bila kedua sisi berubah, pilihan `prefer` yang menang. */
function pick<T>(
  base: T | undefined,
  local: T | undefined,
  remote: T | undefined,
  hasBase: boolean,
  prefer: 'local' | 'remote',
): T | undefined {
  if (same(local, remote)) return local;
  if (!hasBase) return local === undefined ? remote : remote === undefined ? local : prefer === 'local' ? local : remote;
  if (same(local, base)) return remote;
  if (same(remote, base)) return local;
  // Diubah di satu sisi dan dihapus di sisi lain: pertahankan datanya.
  if (local === undefined) return remote;
  if (remote === undefined) return local;
  return prefer === 'local' ? local : remote;
}

function mergeList(base: unknown, local: unknown, remote: unknown, hasBase: boolean, prefer: 'local' | 'remote'): Item[] {
  const index = (v: unknown) =>
    new Map((Array.isArray(v) ? (v as Item[]) : []).filter((x) => x && typeof x.id === 'string').map((x) => [x.id, x]));
  const b = index(base),
    l = index(local),
    r = index(remote);
  const out: Item[] = [];
  for (const id of new Set([...r.keys(), ...l.keys()])) {
    const v = pick(b.get(id), l.get(id), r.get(id), hasBase, prefer);
    if (v) out.push(v);
  }
  return out;
}

function mergeRecord(base: unknown, local: unknown, remote: unknown, hasBase: boolean, prefer: 'local' | 'remote') {
  const b = (base ?? {}) as Record<string, unknown>,
    l = (local ?? {}) as Record<string, unknown>,
    r = (remote ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
    const v = pick(b[k], l[k], r[k], hasBase, prefer);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function mergeVault(
  base: Maybe,
  local: VaultData,
  remote: Maybe,
  prefer: 'local' | 'remote' = base ? 'local' : 'remote',
): VaultData {
  if (!remote || Object.keys(remote).length === 0) return local;
  const hasBase = Boolean(base);
  const lists = Object.fromEntries(
    COLLECTIONS.map((c) => [c, mergeList(base?.[c], local[c], remote[c], hasBase, prefer)]),
  ) as Pick<VaultData, (typeof COLLECTIONS)[number]>;
  const merged: VaultData = {
    ...lists,
    budgets: mergeRecord(base?.budgets, local.budgets, remote.budgets, hasBase, prefer),
    settings: mergeRecord(base?.settings, local.settings, remote.settings, hasBase, prefer),
    plan: mergeRecord(base?.plan, local.plan, remote.plan, hasBase, prefer),
    autoCursor: Math.max(local.autoCursor ?? 0, remote.autoCursor ?? 0),
  };
  if (local.spaces || remote.spaces) {
    merged.rules = mergeList(base?.rules, local.rules, remote.rules, hasBase, prefer) as Book['rules'];
    merged.space = pick(base?.space, local.space, remote.space, hasBase, prefer);
    merged.sharedPersonal = remote.sharedPersonal ?? local.sharedPersonal;
    merged.partnerCursor = Math.max(remote.partnerCursor ?? 0, local.partnerCursor ?? 0);
    const find = (v: Maybe, id: string) => v?.spaces?.find((b) => b.id === id);
    merged.spaces = mergeList(base?.spaces, local.spaces, remote.spaces, hasBase, prefer).map(({ id }) => {
      const b = find(base, id),
        l = find(local, id),
        r = find(remote, id);
      if (!l || !r) return (l ?? r)!;
      const lists = Object.fromEntries(COLLECTIONS.map((c) => [c, mergeList(b?.[c], l[c], r[c], !!b, prefer)]));
      return {
        ...l,
        ...pick(b && info(b), info(l), info(r), !!b, prefer),
        ...lists,
        rules: mergeList(b?.rules, l.rules, r.rules, !!b, prefer) as Book['rules'],
        budgets: mergeRecord(b?.budgets, l.budgets, r.budgets, !!b, prefer),
      } as Book;
    });
  }
  // A move and a simultaneous edit can otherwise leave the same ID in two ledgers.
  for (const collection of ['transactions', 'cards', 'installments'] as const) {
    function locations(v: Maybe) {
      const index = new Map<string, string>();
      for (const item of (v?.[collection] ?? []) as Item[]) index.set(item.id, v?.space?.id ?? 'personal');
      for (const book of v?.spaces ?? []) for (const item of book[collection] ?? []) index.set(item.id, book.id);
      return index;
    }
    const b = locations(base),
      l = locations(local),
      r = locations(remote);
    const retain = (id: string, space: string) =>
      !l.has(id) || !r.has(id) || id.startsWith('demo-') || pick(b.get(id), l.get(id), r.get(id), hasBase, prefer) === space;
    merged[collection] = (merged[collection] as Item[]).filter((x) => retain(x.id, merged.space?.id ?? 'personal'));
    if (merged.spaces)
      merged.spaces = merged.spaces.map((space) => ({
        ...space,
        [collection]: space[collection].filter((x) => retain(x.id, space.id)),
      }));
  }
  // Aplikasi membutuhkan kategori; vault kosong / rusak tidak boleh menghapusnya.
  if (merged.categories.length === 0) merged.categories = local.categories;
  return merged;
}

/** Jumlah catatan nyata milik pengguna (tanpa data contoh, kategori, dan pengaturan). */
export function countUserRecords(v: Maybe): number {
  if (!v) return 0;
  return (
    (v.spaces?.reduce((n, b) => n + countUserRecords(b), 0) ?? 0) +
    COLLECTIONS.filter((c) => c !== 'categories').reduce(
      (n, c) => n + ((v[c] as Item[] | undefined)?.filter((x) => !String(x?.id).startsWith('demo-')).length ?? 0),
      0,
    )
  );
}

/** Buang data contoh sebelum digabung ke akun sungguhan. */
export function withoutDemo(v: VaultData): VaultData {
  const out = { ...v };
  for (const c of COLLECTIONS) out[c] = (v[c] as Item[]).filter((x) => !String(x.id).startsWith('demo-'));
  if (v.spaces)
    out.spaces = v.spaces.map((b) => ({
      ...b,
      ...Object.fromEntries(COLLECTIONS.map((c) => [c, b[c].filter((x) => !x.id.startsWith('demo-'))])),
    }));
  return out;
}
