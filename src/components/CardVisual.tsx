import clsx from 'clsx';
import type { Card } from '../lib/types';
import { formatMoney } from '../lib/format';
import { findCardDesign, type CardNetwork } from '../lib/cardDesigns';

export const CARD_COLORS: Record<string, { label: string; bg: string; light?: boolean }> = {
  sky: { label: 'Sky Blue', bg: 'linear-gradient(135deg,#38bdf8 0%,#0ea5e9 55%,#0284c7 100%)' },
  cyan: { label: 'Cyan', bg: 'linear-gradient(135deg,#67e8f9 0%,#22d3ee 50%,#06b6d4 100%)', light: true },
  ice: { label: 'Biru Muda', bg: 'linear-gradient(135deg,#f0f9ff 0%,#bae6fd 55%,#7dd3fc 100%)', light: true },
  graphite: { label: 'Graphite', bg: 'linear-gradient(135deg,#3f3f46 0%,#18181b 60%,#09090b 100%)' },
  emerald: { label: 'Emerald', bg: 'linear-gradient(135deg,#34d399 0%,#10b981 55%,#059669 100%)' },
  violet: { label: 'Violet', bg: 'linear-gradient(135deg,#c084fc 0%,#9333ea 60%,#6b21a8 100%)' },
  sunset: { label: 'Coral', bg: 'linear-gradient(135deg,#fb923c 0%,#f43f5e 60%,#e11d48 100%)' },
  gold: { label: 'Gold', bg: 'linear-gradient(135deg,#fef08a 0%,#f59e0b 55%,#d97706 100%)', light: true },
};

export const CARD_TYPE_LABEL: Record<Card['type'], string> = {
  credit: 'Kartu Kredit',
  debit: 'Kartu Debit',
  paylater: 'Paylater',
  loan: 'Pinjaman',
  cash: 'Tunai',
};

function NetworkBadge({ network, light }: { network?: CardNetwork; light: boolean }) {
  if (!network) return null;
  if (network === 'mastercard') {
    return (
      <div className="flex items-center" title="Mastercard">
        <span className="h-5 w-5 rounded-full bg-[#eb001b]/90" />
        <span className="-ml-2 h-5 w-5 rounded-full bg-[#f79e1b]/90" />
      </div>
    );
  }
  if (network === 'amex') {
    return (
      <span className="rounded bg-[#006fcf] px-1.5 py-0.5 text-[9px] font-black tracking-tighter text-white shadow-sm">
        AMEX
      </span>
    );
  }
  if (network === 'jcb') {
    return (
      <span className="inline-flex overflow-hidden rounded text-[9px] font-black text-white shadow-sm">
        <i className="bg-sky-600 px-1 not-italic">J</i>
        <i className="bg-rose-600 px-1 not-italic">C</i>
        <i className="bg-emerald-600 px-1 not-italic">B</i>
      </span>
    );
  }
  if (network === 'gpn') {
    return (
      <span className="rounded bg-red-600/90 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-white">
        GPN
      </span>
    );
  }
  if (network === 'unionpay') {
    return (
      <span className="rounded bg-teal-700 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
        UnionPay
      </span>
    );
  }
  return (
    <span className={clsx('text-sm font-black italic tracking-tight', light ? 'text-sky-900' : 'text-white')}>
      VISA
    </span>
  );
}

export function CardVisual({
  card,
  amount,
  small,
  onClick,
  active,
}: {
  card: Pick<Card, 'bank' | 'name' | 'type' | 'last4' | 'color' | 'designId' | 'network' | 'photo'>;
  amount?: number;
  small?: boolean;
  onClick?: () => void;
  active?: boolean;
}) {
  const preset = findCardDesign(card.designId);
  const officialImg = card.photo || preset?.image;
  const c = CARD_COLORS[card.color] ?? CARD_COLORS.sky;
  const light = officialImg ? !!preset?.lightText : !!c.light;
  const network = card.network ?? preset?.network;

  // Authentic official bank card image or user-uploaded physical card photo
  if (officialImg) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={clsx(
          'group relative flex aspect-[1.586] w-full flex-col justify-between overflow-hidden rounded-[16px] text-left shadow-[0_8px_24px_rgba(14,165,233,.16)] ring-1 ring-black/8 transition dark:ring-white/10',
          active && 'ring-4 !ring-accent',
          onClick && 'hover:-translate-y-0.5',
          small ? 'p-2' : 'p-3.5',
        )}
      >
        <img
          src={officialImg}
          alt={card.name || preset?.name || card.bank || 'Kartu'}
          loading="lazy"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />

        {/* Non-intrusive live balance pill & custom user last4 pill (hidden in small gallery picker so 100% of original card face is clear) */}
        {!small && (
          <>
            <div className="relative z-10 flex items-start justify-end">
              {amount !== undefined && (
                <span className="num rounded-full bg-slate-950/65 px-2.5 py-1 text-xs font-bold text-white shadow-sm backdrop-blur-md">
                  {formatMoney(amount, { symbol: false })}
                </span>
              )}
            </div>
            <div className="relative z-10 flex items-end justify-between gap-2">
              {card.last4 ? (
                <span className="rounded-full bg-slate-950/60 px-2 py-0.5 text-[11px] font-semibold tracking-[0.14em] text-white backdrop-blur-md">
                  •••• {card.last4}
                </span>
              ) : (
                <span />
              )}
            </div>
          </>
        )}
      </button>
    );
  }

  // Basic solid/gradient color card (Free tier color circles / Cash)
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'relative flex aspect-[1.586] w-full flex-col justify-between overflow-hidden rounded-[18px] p-4 text-left shadow-[0_8px_24px_rgba(14,165,233,.18)] transition',
        light ? 'text-slate-900 ring-1 ring-sky-200/70' : 'text-white',
        active && 'ring-4 ring-accent/45',
        onClick && 'hover:-translate-y-0.5',
        small && 'p-3',
      )}
      style={{ background: c.bg }}
    >
      <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/15" />

      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={clsx('truncate font-bold', small ? 'text-xs' : 'text-[15px]')}>
            {card.name || card.bank || 'Kartu Baru'}
          </div>
          <div className="text-[11px] opacity-80">
            {card.bank ? `${card.bank} · ` : ''}{CARD_TYPE_LABEL[card.type]}
          </div>
        </div>
        {amount !== undefined && (
          <span className="num shrink-0 rounded-full bg-black/40 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
            {formatMoney(amount, { symbol: false })}
          </span>
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={clsx('font-semibold tracking-[0.18em] opacity-90', small ? 'text-[11px]' : 'text-sm')}>
          {card.last4 ? `•••• ${card.last4}` : ''}
        </span>
        <NetworkBadge network={network} light={light} />
      </div>
    </button>
  );
}
