import { books, project } from './workspaces';
import { uid, useStore } from './store';
import type { Transaction, TxSource } from './types';

export interface TransferInput {
  fromId: string;
  toId: string;
  amount: number;
  fee: number;
  note: string;
  date: string;
}

export const TRANSFER_LABEL = 'Pindah Saldo';

/**
 * Pindah saldo antar dompet: dua sisi ber-`exclude` (saldo berubah, total bulanan tidak),
 * dan biaya admin sebagai pengeluaran biasa.
 */
export function buildTransfer(
  t: TransferInput,
  names: { from: string; to: string },
  transferId: string,
  createdAt: string,
  feeCategoryId: string,
): Transaction[] {
  const base = {
    date: t.date,
    pending: false,
    repeat: 'never' as const,
    adminFee: 0,
    reimbursed: 0,
    tags: ['transfer'],
    createdAt,
    source: 'manual' as TxSource,
    transferId,
  };
  const note = t.note.trim();
  const rows: Transaction[] = [
    {
      ...base,
      id: `${transferId}-out`,
      type: 'expense',
      amount: t.amount,
      note: note || `Ke ${names.to}`,
      cardId: t.fromId,
      categoryId: '',
      exclude: true,
      transferRole: 'out',
    },
    {
      ...base,
      id: `${transferId}-in`,
      type: 'income',
      amount: t.amount,
      note: note || `Dari ${names.from}`,
      cardId: t.toId,
      categoryId: '',
      exclude: true,
      transferRole: 'in',
    },
  ];
  if (t.fee > 0) {
    rows.push({
      ...base,
      id: `${transferId}-fee`,
      type: 'expense',
      amount: t.fee,
      note: 'Biaya admin transfer',
      cardId: t.fromId,
      categoryId: feeCategoryId,
      exclude: false,
      transferRole: 'fee',
    });
  }
  return rows;
}

/** Simpan transfer baru, atau ganti transfer lama secara utuh (kedua sisi selalu seimbang). */
export function saveTransfer(t: TransferInput, existingId?: string) {
  useStore.setState((s) => {
    const all = books(s);
    const owners = (id: string) => all.filter((b) => b.cards.some((c) => c.id === id));
    if (
      !Number.isSafeInteger(t.amount) ||
      !Number.isSafeInteger(t.fee) ||
      t.amount <= 0 ||
      t.fee < 0 ||
      t.fromId === t.toId ||
      owners(t.fromId).length !== 1 ||
      owners(t.toId).length !== 1
    )
      return s;
    const source = owners(t.fromId)[0];
    const dest = owners(t.toId)[0];
    const old = existingId ? all.flatMap((b) => b.transactions).filter((x) => x.transferId === existingId) : [];
    const name = (id: string) => {
      const c = all.flatMap((b) => b.cards).find((x) => x.id === id);
      return c?.name || c?.bank || 'dompet lain';
    };
    const feeCat = source.categories.find((c) => c.id === 'admin')?.id ?? 'other-exp';
    const sharedSide = (id: string) => id === 'shared' || (id === 'personal' && s.sharedPersonal);
    const hidePeer = sharedSide(source.id) !== sharedSide(dest.id);
    const rows = buildTransfer(
      t,
      { from: hidePeer ? 'ruang lain' : name(t.fromId), to: hidePeer ? 'ruang lain' : name(t.toId) },
      existingId ?? `trf-${uid()}`,
      old[0]?.createdAt ?? new Date().toISOString(),
      feeCat,
    ).map((r) => {
      // Pertahankan id & asal (mis. Auto-Catat) saat mengedit transfer yang sudah ada.
      const prev = old.find((o) => o.transferRole === r.transferRole);
      return prev
        ? { ...r, id: prev.id, source: prev.source, provider: prev.provider, tags: prev.tags, createdAt: prev.createdAt }
        : r;
    });
    return project(
      all.map((b) => ({
        ...b,
        transactions: [
          ...b.transactions.filter((x) => !existingId || x.transferId !== existingId),
          ...rows.filter((r) => (r.transferRole === 'in' ? dest : source).id === b.id),
        ],
      })),
      s.active.id,
    );
  });
}
