import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Lock, Plus, X, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { monthLabel, shiftMonth } from '../lib/format';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="group flex items-center gap-2.5">
      <div className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[12px] border-[1.5px] border-sky-300/80 bg-gradient-to-b from-white to-sky-100 p-0.5 shadow-[0_2.5px_0_rgba(14,165,233,0.28)] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:-rotate-3 dark:border-cyan-400/50 dark:from-sky-950 dark:to-cyan-950">
        <img src="/mascot-head.png" alt="AMC Mascot" className="h-full w-full object-contain" />
      </div>
      {!compact && <span className="text-[17px] font-extrabold tracking-tight">AMC</span>}
    </div>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

export function PillGroup({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-0.5 rounded-full border-[1.5px] border-line bg-surface p-1 shadow-[0_2.5px_0_var(--comic-shadow-soft)]">
      {children}
    </div>
  );
}

export function PillBtn({ active, onClick, children, title }: { active?: boolean; onClick?: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={clsx(
        'grid h-8 min-w-8 place-items-center rounded-full px-2 text-sm font-semibold',
        active
          ? 'bg-accent-soft text-accent-strong shadow-[0_2px_0_var(--comic-shadow-soft)]'
          : 'text-muted hover:bg-surface-2 hover:text-fg',
      )}
    >
      {children}
    </button>
  );
}

export function MonthSwitcher({ value, onChange, suffix }: { value: string; onChange: (v: string) => void; suffix?: ReactNode }) {
  return (
    <PillGroup>
      <PillBtn onClick={() => onChange(shiftMonth(value, -1))} title="Bulan sebelumnya"><ChevronLeft size={16} /></PillBtn>
      <span className="px-2 text-[15px] font-semibold">{monthLabel(value)}{suffix}</span>
      <PillBtn onClick={() => onChange(shiftMonth(value, 1))} title="Bulan berikutnya"><ChevronRight size={16} /></PillBtn>
    </PillGroup>
  );
}

export function AddButton({ onClick, title = 'Tambah' }: { onClick: () => void; title?: string }) {
  return <button title={title} onClick={onClick} className="icon-btn"><Plus size={18} /></button>;
}

export function EmptyState({ icon: Icon, title, desc, children }: { icon: LucideIcon; title: string; desc: string; children?: ReactNode }) {
  return (
    <div className="card bg-halftone-sky flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border-[1.5px] border-line bg-surface text-accent shadow-[0_3px_0_var(--comic-shadow-soft)]">
        <Icon size={22} />
      </div>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-md text-[15px] text-muted">{desc}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function PremiumLocked({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="card bg-halftone-sky flex flex-col items-center px-6 py-16 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border-[1.5px] border-sky-300 bg-accent-soft text-accent-strong shadow-[0_3px_0_var(--comic-shadow)]">
        <Lock size={20} />
      </div>
      <h3 className="text-lg font-semibold">{title} adalah fitur Premium</h3>
      <p className="mt-1.5 max-w-md text-muted">{desc}</p>
      <Link to="/pricing" className="btn-primary mt-5">Bandingkan paket</Link>
    </div>
  );
}

export function PremiumBadge() {
  return <span className="manga-badge px-2 py-0.5 text-[11px]"><Lock size={10} />Premium</span>;
}

/** Manga / Comic Style Spring Toggle with squash-stretch thumb & radial comic pop rays */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  const [burstKey, setBurstKey] = useState(0);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setBurstKey((k) => k + 1);
  }, [checked]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      data-checked={checked}
      data-manga-tone={checked ? 'sky' : 'sky'}
      onClick={() => onChange(!checked)}
      className={clsx(
        'manga-toggle relative h-8 w-[54px] shrink-0 rounded-full',
        checked ? 'bg-gradient-to-r from-sky-400 to-cyan-500' : 'bg-surface-2',
      )}
    >
      {/* Subtle comic halftone dots inside active track */}
      {checked && <span className="bg-halftone-dense pointer-events-none absolute inset-0 rounded-full opacity-90" />}

      {/* Radial comic impact rays that burst when toggled */}
      {burstKey > 0 && (
        <svg
          key={burstKey}
          className={clsx(
            'manga-ray-burst pointer-events-none absolute -top-3.5 h-14 w-14',
            checked ? '-right-3.5 text-sky-400' : '-left-3.5 text-cyan-400',
          )}
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
        >
          <path d="M24 3v6M38 10l-4.5 4.5M45 24h-6M38 38l-4.5-4.5M10 10l4.5 4.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      )}

      {/* Squash & stretch thumb */}
      <span
        key={burstKey}
        className={clsx(
          'manga-toggle-thumb absolute top-[2.5px] grid h-[24px] w-[24px] place-items-center rounded-full border border-sky-200/80 bg-white',
          checked ? 'left-[25px] text-sky-500' : 'left-[3px] text-muted/60',
          burstKey > 0 && (checked ? 'manga-thumb-on' : 'manga-thumb-off'),
        )}
      >
        {checked ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        ) : (
          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />
        )}
      </span>
    </button>
  );
}

export function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-line/70 bg-surface-2 px-4 py-3 transition-colors hover:border-accent/60">
        <span className="text-[15px] font-medium">{label}</span>
        <Toggle checked={checked} onChange={onChange} label={label} />
      </div>
      {hint && <p className="mt-1.5 px-1 text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-full border-[1.5px] border-line bg-surface-2 p-1 shadow-[0_2px_0_var(--comic-shadow-soft)]">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={clsx(
              'rounded-full px-3.5 py-1.5 text-sm font-bold',
              active
                ? 'bg-gradient-to-r from-sky-400 to-cyan-500 text-white shadow-[0_2.5px_0_#0284c7] dark:text-slate-950'
                : 'text-muted hover:text-fg',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Sheet({ title, onClose, onSave, children, wide }: { title: ReactNode; onClose: () => void; onSave?: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onSave) onSave();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose, onSave]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-sky-950/25 backdrop-blur-[3px] sm:items-center" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className={clsx(
          'sheet-in manga-panel max-h-[92vh] w-full overflow-y-auto rounded-t-[28px] bg-surface p-5 shadow-2xl sm:rounded-[28px]',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-[560px]',
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <button onClick={onClose} className="icon-btn" aria-label="Tutup"><X size={18} /></button>
          <div className="flex-1 text-center font-bold">{title}</div>
          {onSave ? (
            <button
              onClick={onSave}
              aria-label="Simpan"
              className="grid h-10 w-10 place-items-center rounded-full border-[1.5px] border-sky-600 bg-gradient-to-br from-sky-400 to-cyan-500 text-white shadow-[0_3px_0_#0284c7] hover:-translate-y-0.5 active:translate-y-0.5"
            >
              <Check size={18} strokeWidth={2.6} />
            </button>
          ) : (
            <div className="w-10" />
          )}
        </div>
        {children}
        {onSave && <p className="mt-5 text-center text-xs text-muted">Ctrl+↩ simpan · Esc tutup</p>}
      </div>
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 px-1 text-[13px] font-semibold text-muted">{children}</div>;
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx('h-2.5 w-full overflow-hidden rounded-full border border-line/80 bg-surface-2', className)}>
      <div
        className="manga-progress-fill h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-500 transition-all duration-300"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}
