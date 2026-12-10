import clsx from 'clsx';
import type { Card } from '../lib/types';
import { formatMoney } from '../lib/format';
import { findCardDesign, type CardNetwork, type CardPattern } from '../lib/cardDesigns';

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

function PatternArt({ pattern, light }: { pattern: CardPattern; light: boolean }) {
  const stroke = light ? 'rgba(15,41,66,0.14)' : 'rgba(255,255,255,0.16)';
  switch (pattern) {
    case 'centurion':
      return (
        <svg viewBox="0 0 320 200" className="pointer-events-none absolute inset-0 h-full w-full">
          <rect x="10" y="10" width="300" height="180" rx="12" fill="none" stroke={stroke} strokeWidth="2" />
          <rect x="15" y="15" width="290" height="170" rx="9" fill="none" stroke={stroke} strokeWidth="0.9" strokeDasharray="4 2" />
          <circle cx="160" cy="100" r="46" fill="none" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
    case 'sapphire':
      return (
        <svg viewBox="0 0 320 200" className="pointer-events-none absolute inset-0 h-full w-full">
          <polygon points="160,10 310,75 250,195 70,195 10,75" fill="none" stroke={stroke} strokeWidth="1.3" />
          <polygon points="160,35 275,90 220,180 100,180 45,90" fill={light ? 'rgba(14,165,233,0.08)' : 'rgba(255,255,255,0.06)'} stroke={stroke} strokeWidth="1" />
          <line x1="160" y1="10" x2="160" y2="195" stroke={stroke} strokeWidth="0.8" />
        </svg>
      );
    case 'waves':
      return (
        <svg viewBox="0 0 320 200" className="pointer-events-none absolute inset-0 h-full w-full">
          <path d="M-20,130 C70,80 150,175 340,105" fill="none" stroke={stroke} strokeWidth="18" />
          <path d="M-20,160 C90,110 180,195 340,135" fill="none" stroke={stroke} strokeWidth="8" />
        </svg>
      );
    case 'batik':
      return (
        <svg viewBox="0 0 320 200" className="pointer-events-none absolute inset-0 h-full w-full opacity-80">
          <defs>
            <pattern id="btk" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="14" cy="14" r="10" fill="none" stroke={stroke} strokeWidth="1" />
              <circle cx="14" cy="14" r="3" fill={stroke} />
            </pattern>
          </defs>
          <rect x="130" y="0" width="190" height="200" fill="url(#btk)" />
        </svg>
      );
    case 'brushed':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 1px, transparent 1px, transparent 5px)',
          }}
        />
      );
    case 'aurora':
      return (
        <>
          <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-cyan-200/30 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-14 left-6 h-40 w-40 rounded-full bg-sky-300/25 blur-2xl" />
        </>
      );
    case 'horizon':
      return (
        <svg viewBox="0 0 320 200" className="pointer-events-none absolute inset-0 h-full w-full">
          <ellipse cx="230" cy="175" rx="170" ry="95" fill={light ? 'rgba(14,165,233,0.1)' : 'rgba(255,255,255,0.08)'} stroke={stroke} strokeWidth="1.5" />
        </svg>
      );
    case 'carbon':
      return (
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.35) 1px, transparent 1px)',
            backgroundSize: '8px 8px',
          }}
        />
      );
    case 'minimal':
    default:
      return <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/15" />;
  }
}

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
  // Visa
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
  const c = CARD_COLORS[card.color] ?? CARD_COLORS.sky;
  const bg = preset ? preset.bg : c.bg;
  const light = card.photo ? false : preset ? preset.lightText : !!c.light;
  const network = card.network ?? preset?.network;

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
      style={card.photo ? undefined : { background: bg }}
    >
      {card.photo ? (
        <>
          <img src={card.photo} alt={card.name || 'Kartu'} className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-black/35" />
        </>
      ) : (
        <PatternArt pattern={preset?.pattern ?? 'minimal'} light={light} />
      )}

      {/* Top row: Bank/Card name & remaining balance pill */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={clsx('truncate font-bold', small ? 'text-xs' : 'text-[15px]')}>
            {card.name || preset?.name || card.bank || 'Kartu Baru'}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] opacity-80">
            <span>{card.bank || preset?.bank ? `${card.bank || preset?.bank} · ` : ''}{CARD_TYPE_LABEL[card.type]}</span>
            {preset?.badge && !small && (
              <span className={clsx('rounded px-1.5 py-0.2 text-[9px] font-extrabold tracking-wider', light ? 'bg-slate-900/10' : 'bg-white/15')}>
                {preset.badge}
              </span>
            )}
          </div>
        </div>
        {amount !== undefined && (
          <span className="num shrink-0 rounded-full bg-black/40 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
            {formatMoney(amount, { symbol: false })}
          </span>
        )}
      </div>

      {/* Middle row: Realistic EMV metallic chip + contactless wave (hidden on small thumbnails or cash) */}
      {!small && card.type !== 'cash' && !card.photo && (
        <div className="relative z-10 flex items-center gap-2 opacity-90">
          <div
            className="h-6 w-8 rounded-[5px] border border-black/15 shadow-inner"
            style={{
              background: light
                ? 'linear-gradient(135deg,#cbd5e1,#94a3b8)'
                : 'linear-gradient(135deg,#fde68a,#eab308)',
            }}
          />
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="opacity-70">
            <path d="M8.5 14.5A3.5 3.5 0 0 0 8.5 9.5" />
            <path d="M12 17a7 7 0 0 0 0-10" />
            <path d="M15.5 19.5a10.5 10.5 0 0 0 0-15" />
          </svg>
        </div>
      )}

      {/* Bottom row: Last 4 digits & Network Logo */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={clsx('font-semibold tracking-[0.18em] opacity-90', small ? 'text-[11px]' : 'text-sm')}>
          {card.last4 ? `•••• ${card.last4}` : ''}
        </span>
        <NetworkBadge network={network} light={light} />
      </div>
    </button>
  );
}
