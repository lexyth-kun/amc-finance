import { useEffect, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, Lock, Plus, X, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { monthLabel, shiftMonth } from '../lib/format';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[12px] bg-gradient-to-b from-white to-sky-100 dark:from-sky-950 dark:to-cyan-950 p-0.5 shadow-sm ring-1 ring-sky-200/70 dark:ring-cyan-500/30">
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
  return <div className="flex items-center gap-0.5 rounded-full bg-surface p-1 shadow-[0_1px_3px_rgba(2,32,64,.08)]">{children}</div>;
}

export function PillBtn({ active, onClick, children, title }: { active?: boolean; onClick?: () => void; children: ReactNode; title?: string }) {
  return (
    <button title={title} onClick={onClick}
      className={clsx('grid h-8 min-w-8 place-items-center rounded-full px-2 text-sm', active ? 'bg-accent-soft text-accent-strong' : 'text-muted hover:text-fg')}>
      {children}
    </button>
  );
}

export function MonthSwitcher({ value, onChange, suffix }: { value: string; onChange: (v: string) => void; suffix?: ReactNode }) {
  return (
    <PillGroup>
      <PillBtn onClick={() => onChange(shiftMonth(value, -1))}><ChevronLeft size={16} /></PillBtn>
      <span className="px-2 text-[15px] font-semibold">{monthLabel(value)}{suffix}</span>
      <PillBtn onClick={() => onChange(shiftMonth(value, 1))}><ChevronRight size={16} /></PillBtn>
    </PillGroup>
  );
}

export function AddButton({ onClick, title = 'Tambah' }: { onClick: () => void; title?: string }) {
  return <button title={title} onClick={onClick} className="icon-btn"><Plus size={18} /></button>;
}

export function EmptyState({ icon: Icon, title, desc, children }: { icon: LucideIcon; title: string; desc: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-muted"><Icon size={20} /></div>
      <h3 className="text-[17px] font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-md text-[15px] text-muted">{desc}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function PremiumLocked({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="card flex flex-col items-center px-6 py-16 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent-strong"><Lock size={20} /></div>
      <h3 className="text-lg font-semibold">{title} adalah fitur Premium</h3>
      <p className="mt-1.5 max-w-md text-muted">{desc}</p>
      <Link to="/pricing" className="btn-primary mt-5">Bandingkan paket</Link>
    </div>
  );
}

export function PremiumBadge() {
  return <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong"><Lock size={10} />Premium</span>;
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!checked)}
      className={clsx('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-line')}>
      <span className={clsx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-3">
        <span className="text-[15px]">{label}</span>
        <Toggle checked={checked} onChange={onChange} />
      </div>
      {hint && <p className="mt-1.5 px-1 text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-full bg-surface-2 p-1">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={clsx('rounded-full px-3.5 py-1.5 text-sm font-semibold transition', value === o.value ? 'bg-primary text-primary-fg' : 'text-muted')}>
          {o.label}
        </button>
      ))}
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()}
        className={clsx('sheet-in max-h-[92vh] w-full overflow-y-auto rounded-t-[28px] bg-surface p-5 shadow-2xl sm:rounded-[28px]', wide ? 'sm:max-w-2xl' : 'sm:max-w-[560px]')}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <button onClick={onClose} className="icon-btn border border-line"><X size={18} /></button>
          <div className="flex-1 text-center font-semibold">{title}</div>
          {onSave ? <button onClick={onSave} className="grid h-10 w-10 place-items-center rounded-full bg-primary text-primary-fg"><Check size={18} /></button> : <div className="w-10" />}
        </div>
        {children}
        {onSave && <p className="mt-5 text-center text-xs text-muted">Ctrl+↩ simpan · Esc tutup</p>}
      </div>
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 px-1 text-[13px] font-medium text-muted">{children}</div>;
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx('h-2 w-full overflow-hidden rounded-full bg-surface-2', className)}>
      <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}
