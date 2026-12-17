import { useEffect, useState } from 'react';
import { Banknote } from 'lucide-react';
import clsx from 'clsx';
import type { Card } from '../lib/types';
import { onBrand, providerBrand, walletBrand, type WalletBrand } from '../lib/wallets';

type Size = 'sm' | 'md' | 'lg';

const SIZE: Record<Size, { px: number; box: string; text: string; icon: number }> = {
  sm: { px: 24, box: 'h-6 w-6 rounded-[7px]', text: 'text-[9.5px]', icon: 14 },
  md: { px: 36, box: 'h-9 w-9 rounded-[10px]', text: 'text-[11px]', icon: 18 },
  lg: { px: 40, box: 'h-10 w-10 rounded-[11px]', text: 'text-[11.5px]', icon: 20 },
};

export interface BankLogoProps {
  card?: Pick<Card, 'bank' | 'name' | 'type'>;
  providerKey?: string;
  displayName?: string;
  brand?: WalletBrand;
  size?: Size;
  /** Default `true` karena selalu berdampingan dengan nama bank/dompet yang terlihat. */
  decorative?: boolean;
  label?: string;
  /** Gunakan `low` hanya untuk gambar di dalam modal/sheet yang awalnya tersembunyi. */
  priority?: 'normal' | 'low';
  className?: string;
}

/** Logo resmi bank & e-wallet Indonesia dalam bingkai squircle seragam (fallback otomatis ke inisial merek). */
export function BankLogo({
  card,
  providerKey,
  displayName,
  brand,
  size = 'md',
  decorative = true,
  label,
  priority = 'normal',
  className,
}: BankLogoProps) {
  const b = brand ?? (card ? walletBrand(card) : providerKey ? providerBrand(providerKey, displayName) : { color: '#0369a1', short: '?', kind: 'bank' as const });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [b.logo]);

  const s = SIZE[size];

  if (b.kind === 'cash') {
    return (
      <span
        aria-hidden={decorative || undefined}
        className={clsx('grid shrink-0 place-items-center bg-emerald-600 text-white ring-1 ring-black/10 dark:ring-white/15', s.box, className)}
      >
        <Banknote size={s.icon} strokeWidth={2.2} />
      </span>
    );
  }

  if (b.logo && !failed) {
    return (
      <span
        aria-hidden={decorative || undefined}
        className={clsx('relative block shrink-0 overflow-hidden bg-white ring-1 ring-black/10 dark:ring-white/15', s.box, className)}
      >
        <img
          src={b.logo}
          alt={decorative ? '' : (label ?? displayName ?? card?.name ?? card?.bank ?? b.short)}
          width={s.px}
          height={s.px}
          decoding="async"
          loading={priority === 'low' ? 'lazy' : undefined}
          fetchPriority={priority === 'low' ? 'low' : undefined}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden={decorative || undefined}
      className={clsx('grid shrink-0 place-items-center font-bold ring-1 ring-black/10 dark:ring-white/15', s.box, s.text, className)}
      style={{ background: b.color, color: onBrand(b.color) }}
    >
      {b.short}
    </span>
  );
}
