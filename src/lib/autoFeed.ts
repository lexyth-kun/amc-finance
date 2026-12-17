/**
 * Menerapkan transaksi Auto-Catat dari server ke daftar transaksi lokal.
 *
 * Server tidak pernah menulis ke vault. Ia hanya menambah baris di aliran operasi, dan aplikasi
 * menerapkannya satu kali per nomor urut (`autoCursor` ikut tersimpan di vault). Karena itu:
 * - id transaksi tetap, sehingga dua perangkat tidak membuat salinan ganda;
 * - transaksi yang sudah diedit atau dihapus pengguna tidak ditimpa atau dihidupkan lagi.
 */
import type { Card, Category, Transaction } from './types';
import { providerByKey } from './notif/providers.ts';

export interface FeedOp {
  seq: number;
  op: 'upsert' | 'patch' | 'delete';
  txId: string;
  payload: Partial<Transaction> & Record<string, unknown>;
}

interface Context {
  cards: Pick<Card, 'id' | 'bank' | 'name' | 'type'>[];
  categories: Pick<Category, 'id' | 'kind'>[];
  guessCategory?: (text: string, type: Transaction['type']) => string;
}

/** Dompet milik pengguna yang namanya cocok dengan provider; null bila tidak ada atau lebih dari satu. */
export function matchProviderCard(providerKey: string, cards: Context['cards']): string | null {
  const p = providerByKey(providerKey);
  if (!p) return null;
  const hits = cards.filter((c) => c.type !== 'cash' && c.type !== 'credit' && p.match.test(`${c.bank} ${c.name}`));
  return hits.length === 1 ? hits[0].id : null;
}

function complete(payload: FeedOp['payload'], id: string, ctx: Context): Transaction {
  const t = payload as Transaction;
  const cardOk = t.cardId && ctx.cards.some((c) => c.id === t.cardId);
  const catOk = ctx.categories.some((c) => c.id === t.categoryId && c.kind === t.type);
  return {
    ...t,
    id,
    cardId: cardOk ? t.cardId : matchProviderCard(String(payload.provider ?? ''), ctx.cards),
    categoryId: catOk ? t.categoryId : (ctx.guessCategory?.(t.note, t.type) ?? ctx.categories.filter((c) => c.kind === t.type).at(-1)?.id ?? ''),
  };
}

export function applyOps(transactions: Transaction[], ops: FeedOp[], ctx: Context): Transaction[] {
  const byId = new Map(transactions.map((t) => [t.id, t]));
  for (const o of [...ops].sort((a, b) => a.seq - b.seq)) {
    const current = byId.get(o.txId);
    if (o.op === 'upsert' && !current) byId.set(o.txId, complete(o.payload, o.txId, ctx));
    else if (o.op === 'patch' && current) {
      const next = { ...current, ...o.payload } as Transaction & Record<string, unknown>;
      for (const [k, v] of Object.entries(o.payload)) if (v === null) delete next[k];
      byId.set(o.txId, next);
    } else if (o.op === 'delete') byId.delete(o.txId);
  }
  return [...byId.values()];
}
