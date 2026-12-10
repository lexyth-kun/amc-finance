import clsx from 'clsx';
import type { Card } from '../lib/types';
import { formatMoney } from '../lib/format';

export const CARD_COLORS: Record<string, { label: string; bg: string }> = {
  sky: { label: 'Sky', bg: 'linear-gradient(135deg,#38bdf8,#0369a1)' },
  ocean: { label: 'Ocean', bg: 'linear-gradient(135deg,#0c4a6e,#082f49)' },
  graphite: { label: 'Graphite', bg: 'linear-gradient(135deg,#3f3f46,#09090b)' },
  ice: { label: 'Ice', bg: 'linear-gradient(135deg,#e0f2fe,#93c5fd)' },
  emerald: { label: 'Emerald', bg: 'linear-gradient(135deg,#34d399,#065f46)' },
  violet: { label: 'Violet', bg: 'linear-gradient(135deg,#a78bfa,#4c1d95)' },
  sunset: { label: 'Sunset', bg: 'linear-gradient(135deg,#fb923c,#be123c)' },
  gold: { label: 'Gold', bg: 'linear-gradient(135deg,#fde68a,#b45309)' },
};

export const CARD_TYPE_LABEL: Record<Card['type'], string> = {
  credit: 'Kartu Kredit', debit: 'Kartu Debit', paylater: 'Paylater', loan: 'Pinjaman', cash: 'Tunai',
};

export function CardVisual({ card, amount, small, onClick, active }: { card: Pick<Card, 'bank' | 'name' | 'type' | 'last4' | 'color'>; amount?: number; small?: boolean; onClick?: () => void; active?: boolean }) {
  const c = CARD_COLORS[card.color] ?? CARD_COLORS.sky;
  const light = card.color === 'ice' || card.color === 'gold';
  return (
    <button type="button" onClick={onClick}
      className={clsx('relative flex aspect-[1.586] w-full flex-col justify-between overflow-hidden rounded-[18px] p-4 text-left shadow-[0_8px_24px_rgba(2,32,64,.18)] transition',
        light ? 'text-slate-900' : 'text-white', active && 'ring-4 ring-accent/40', onClick && 'hover:-translate-y-0.5', small && 'p-3')}
      style={{ background: c.bg }}>
      <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{card.name || card.bank || 'Kartu Baru'}</div>
          <div className="text-xs opacity-75">{card.bank ? `${card.bank} · ` : ''}{CARD_TYPE_LABEL[card.type]}</div>
        </div>
        {amount !== undefined && <span className="num shrink-0 rounded-full bg-black/35 px-2.5 py-1 text-xs font-semibold text-white">{formatMoney(amount, { symbol: false })}</span>}
      </div>
      <div className="flex justify-end text-sm font-semibold tracking-[0.2em] opacity-90">{card.last4 ? `•••• ${card.last4}` : ''}</div>
    </button>
  );
}
