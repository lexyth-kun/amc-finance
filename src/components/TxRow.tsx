import { ArrowLeftRight, Check } from 'lucide-react';
import clsx from 'clsx';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { dayLabel, todayKey, useMoney } from '../lib/format';
import { SOURCE_LABEL, txSource, txTime } from '../lib/wallets';
import type { Transaction } from '../lib/types';

const SOURCE_STYLE = {
  auto: 'bg-emerald-500/15 text-success',
  chat: 'bg-accent-soft text-accent-strong',
  scan: 'bg-amber-500/15 text-warn',
  manual: 'bg-surface-2 text-muted',
  import: 'bg-surface-2 text-muted',
} as const;

/** Satu baris mutasi. Ketuk ikon = ganti kategori, ketuk baris = edit. */
export function TxRow({ t, showDate, select }: { t: Transaction; showDate?: boolean; select?: { checked: boolean; toggle: () => void } }) {
  const cat = useStore((s) => s.categories.find((c) => c.id === t.categoryId));
  const card = useStore((s) => s.cards.find((c) => c.id === t.cardId));
  const colorCode = useStore((s) => s.settings.colorCode);
  const open = useUI((s) => s.open);
  const money = useMoney();

  const isTransfer = t.transferRole === 'out' || t.transferRole === 'in';
  const source = txSource(t);
  const time = txTime(t);
  const when = showDate ? [t.date === todayKey() ? 'Hari ini' : dayLabel(t.date).replace(/^\w+, /, ''), time].filter(Boolean).join(' ') : time;
  const title = (t.test?'Uji · ':'')+(t.note || cat?.name || 'Transaksi');
  const extraTags = t.tags.filter((x) => !['auto', 'chat', 'struk', 'transfer', 'impor-csv'].includes(x));

  return (
    <div className="flex items-center gap-3 pl-3.5">
      {select ? (
        <span className={clsx('grid h-6 w-6 shrink-0 place-items-center rounded-full border', select.checked ? 'border-transparent bg-primary text-primary-fg' : 'border-line')}>
          {select.checked && <Check size={14} strokeWidth={3} />}
        </span>
      ) : (
        <button
          type="button"
          disabled={isTransfer}
          onClick={() => open('category', t.id)}
          aria-label={isTransfer ? undefined : `Ganti kategori ${title}, sekarang ${cat?.name ?? 'belum ada'}`}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-2 text-xl disabled:cursor-default"
          style={!isTransfer && cat ? { background: `color-mix(in srgb, ${cat.color} 15%, var(--surface))` } : undefined}
        >
          {isTransfer ? <ArrowLeftRight size={19} className="text-accent-strong" /> : (cat?.icon ?? '💸')}
        </button>
      )}
      <button
        type="button"
        onClick={() => (select ? select.toggle() : open(t.transferId ? 'quick' : 'tx', t.id))}
        aria-pressed={select?.checked}
        className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-3.5 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold leading-snug">{title}</span>
          <span className="mt-0.5 flex items-center gap-1.5 overflow-hidden text-[12.5px] text-muted">
            <span className={clsx('shrink-0 rounded px-1.5 py-px text-[11px] font-semibold', SOURCE_STYLE[source])}>{SOURCE_LABEL[source]}</span>
            <span className="truncate">
              {[when, card ? card.name || card.bank : 'Tanpa dompet', isTransfer ? 'Pindah saldo' : '', t.pending ? 'Pending' : '', t.reimbursed > 0 ? 'Reimburse' : '', ...extraTags.map((x) => `#${x}`)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
        </span>
        <span
          className={clsx(
            'num shrink-0 text-[15px] font-bold',
            isTransfer ? 'text-muted' : colorCode && (t.type === 'income' ? 'text-success' : 'text-danger'),
            t.pending && 'opacity-60',
          )}
        >
          {money(t.type === 'expense' ? -(t.amount + (t.adminFee || 0)) : t.amount, { sign: true })}
        </span>
      </button>
    </div>
  );
}
