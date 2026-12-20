import type { Packed } from '../workspaces.ts';
import type { Direction } from './parser.ts';

export interface Classification {
  id: string;
  cardId: string;
  merchant: string;
  description: string;
  fromCategory: string;
  toCategory: string;
}

export interface Signal {
  family: string;
  direction: Direction | null;
  text: string;
  merchant: string;
  categoryId: string | null;
}
const normalize = (v: string) => v.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();

export function routeNotification(v: Packed, signal: Signal) {
  const text = normalize(signal.text);
  const ledgers = [{ ...v, id: v.space?.id ?? 'personal', archived: v.space?.archived }, ...(v.spaces ?? [])];
  const hits = ledgers.flatMap((book) =>
    (book.cards ?? [])
      .filter((c) => {
        const alias = normalize(c.notificationKey ?? '');
        if (c.notificationProvider !== signal.family || alias.length < 3) return false;
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp('(?:^|[^\\p{L}\\p{N}])' + escaped + '(?=$|[^\\p{L}\\p{N}])', 'u').test(text);
      })
      .map((card) => ({ book, card })),
  );
  if (hits.length !== 1 || hits[0].book.archived) return null;
  const { book, card } = hits[0];
  const valid = (id: string | null) => book.categories?.some((c) => c.id === id && c.kind === signal.direction);
  const matches = (book.rules ?? []).filter(
    (r) =>
      (!r.cardId || r.cardId === card.id) &&
      (!r.fromCategory || r.fromCategory === signal.categoryId) &&
      (!r.merchant || normalize(signal.merchant).includes(normalize(r.merchant))) &&
      (!r.description || text.includes(normalize(r.description))) &&
      valid(r.toCategory),
  );
  const targets = new Set(matches.map((r) => r.toCategory));
  if (targets.size > 1) return null;
  return {
    workspaceId: book.id,
    accountId: card.id,
    categoryId: matches[0]?.toCategory ?? (valid(signal.categoryId) ? signal.categoryId : null),
  };
}
