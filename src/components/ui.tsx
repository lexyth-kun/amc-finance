import { useEffect, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Lock, Plus, X, type LucideIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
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
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
      <h1 className="text-[22px] font-bold tracking-tight">{title}</h1>
      <div className="flex max-w-full flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/** Tombol kembali: ke halaman sebelumnya, atau Beranda bila halaman ini dibuka langsung. */
export function BackButton({ className }: { className?: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      aria-label="Kembali"
      onClick={() => {
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (idx > 0) navigate(-1);
        else navigate('/overview', { replace: true });
      }}
      className={clsx('grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg hover:bg-surface-2', className)}
    >
      <ArrowLeft size={21} />
    </button>
  );
}

/** Header halaman layar penuh (tanpa bilah atas aplikasi). */
export function ImmersiveHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div data-sticky-header className="sticky top-0 z-30 -mx-4 mb-4 w-auto !max-w-none border-b border-line bg-surface px-2 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
      <div className="amc-measure flex items-center gap-1">
        <BackButton />
        <h1 className="min-w-0 flex-1 truncate text-[17px] font-bold">{title}</h1>
        <div className="flex items-center gap-1">{children}</div>
      </div>
    </div>
  );
}

export function PillGroup({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-0.5 rounded-full border border-line bg-surface p-1">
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
          ? 'bg-accent-soft text-accent-strong'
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
      <span className="whitespace-nowrap px-1.5 text-[15px] font-semibold">{monthLabel(value)}{suffix}</span>
      <PillBtn onClick={() => onChange(shiftMonth(value, 1))} title="Bulan berikutnya"><ChevronRight size={16} /></PillBtn>
    </PillGroup>
  );
}

export function AddButton({ onClick, title = 'Tambah' }: { onClick: () => void; title?: string }) {
  return <button title={title} onClick={onClick} className="icon-btn"><Plus size={18} /></button>;
}

export function EmptyState({ icon: Icon, title, desc, children }: { icon: LucideIcon; title: string; desc: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent-strong">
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
    <div className="card flex flex-col items-center px-6 py-16 text-center">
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

/** Sakelar nyala/mati. */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-200 before:absolute before:-inset-2 before:content-[\'\']',
        checked ? 'bg-[#0284c7]' : 'bg-slate-400/80 dark:bg-slate-600',
      )}
    >
      <span
        className={clsx(
          'absolute top-[3px] grid h-6 w-6 place-items-center rounded-full bg-white text-[#0284c7] shadow-sm transition-[left] duration-200',
          checked ? 'left-[23px]' : 'left-[3px]',
        )}
      >
        {checked && <Check size={13} strokeWidth={3.2} />}
      </span>
    </button>
  );
}

export function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
        <span className="text-[15px] font-medium">{label}</span>
        <Toggle checked={checked} onChange={onChange} label={label} />
      </div>
      {hint && <p className="mt-1.5 px-1 text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="hscroll !inline-flex max-w-full rounded-full border border-line bg-surface-2 p-1">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            className={clsx(
              'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold',
              active ? 'bg-primary text-primary-fg shadow-sm' : 'text-muted hover:text-fg',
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        data-scroll-area
        onMouseDown={(e) => e.stopPropagation()}
        className={clsx(
          'sheet-in max-h-[94%] w-full overflow-y-auto overscroll-contain rounded-t-[24px] border-t border-line bg-surface px-4 shadow-2xl',
          'pb-[max(1.25rem,env(safe-area-inset-bottom))]',
          wide ? 'max-w-full' : 'amc-measure',
        )}
      >
        {/* Tutup & Simpan tetap terlihat walau isi sheet digulir atau keyboard terbuka */}
        <div data-sticky-header className="sticky top-0 z-20 -mx-4 mb-3 flex items-center justify-between gap-3 rounded-t-[24px] bg-surface px-4 pb-2.5 pt-3.5">
          <button onClick={onClose} className="icon-btn shrink-0" aria-label="Tutup"><X size={18} /></button>
          <div className="min-w-0 flex-1 text-center font-bold">{title}</div>
          {onSave ? (
            <button
              onClick={onSave}
              aria-label="Simpan"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-fg shadow-sm"
            >
              <Check size={19} strokeWidth={2.8} />
            </button>
          ) : (
            <div className="w-10 shrink-0" />
          )}
        </div>
        {children}
        {onSave && <p className="kbd-hint mt-5 text-center text-xs text-muted">Ctrl+↩ simpan · Esc tutup</p>}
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
