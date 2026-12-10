import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { Bell, CreditCard, LayoutGrid, PanelLeft, Plus, Settings as Gear, User, X, Lock, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { NAV } from '../lib/nav';
import { useStore, useIsPremium } from '../lib/store';
import { useAuthSync, useSyncEngine } from '../lib/sync';
import { useUI } from '../lib/ui';
import { EARLY_ACCESS, FREE_LIMITS, LIMIT_LABEL } from '../lib/plan';
import { Logo } from './ui';
import { SheetHost } from './forms';

function useTheme() {
  const { theme, textSize, reduceMotion } = useStore((s) => s.settings);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#04080e' : '#f2f7fb');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    document.documentElement.dataset.text = textSize;
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
  }, [textSize, reduceMotion]);
}

export function AddMenu({ align = 'right', up = false }: { align?: 'right' | 'center'; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const openSheet = useUI((s) => s.open);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const items = [
    { label: 'Tambah Transaksi', k: 'tx' as const },
    { label: 'Tambah Kartu', k: 'card' as const },
    { label: 'Tambah Tagihan', k: 'bill' as const },
    { label: 'Tambah Aset', k: 'asset' as const },
  ];
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className={up ? 'grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-fg shadow-lg' : 'icon-btn'}>
        <Plus size={up ? 24 : 18} />
      </button>
      {open && (
        <div className={clsx('absolute z-40 w-52 rounded-2xl bg-surface p-1.5 shadow-xl ring-1 ring-line',
          up ? 'bottom-16 left-1/2 -translate-x-1/2' : align === 'right' ? 'right-0 top-12' : 'left-1/2 top-12 -translate-x-1/2')}>
          {items.map((i) => (
            <button key={i.k} onClick={() => { setOpen(false); openSheet(i.k); }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] hover:bg-surface-2">
              <Plus size={15} className="text-accent" />{i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Sidebar() {
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);
  const setSettings = useStore((s) => s.setSettings);
  const premium = useIsPremium();
  const plan = useStore((s) => s.plan);
  const user = useAuthSync((s) => s.user);
  const syncStatus = useAuthSync((s) => s.status);
  const syncDot =
    syncStatus === 'synced'
      ? 'bg-emerald-500'
      : syncStatus === 'syncing' || syncStatus === 'pending'
        ? 'bg-sky-400 animate-pulse'
        : syncStatus === 'offline'
          ? 'bg-amber-400'
          : syncStatus === 'error'
            ? 'bg-red-500'
            : 'bg-slate-400';

  return (
    <aside className={clsx('fixed inset-y-3 left-3 z-30 hidden flex-col rounded-[22px] bg-surface shadow-[0_4px_24px_rgba(2,32,64,.08)] transition-all md:flex',
      collapsed ? 'w-[68px]' : 'w-[232px]')}>
      <div className={clsx('flex items-center px-4 pb-2 pt-4', collapsed ? 'flex-col gap-3' : 'justify-between')}>
        <Link to="/overview"><Logo compact={collapsed} /></Link>
        <button onClick={() => setSettings({ sidebarCollapsed: !collapsed })} className="text-muted hover:text-fg" title="Ciutkan sidebar"><PanelLeft size={18} /></button>
      </div>
      <nav className="flex-1 overflow-y-auto px-2.5 pb-2">
        {NAV.map((g, gi) => (
          <div key={gi} className="mt-1">
            {g.title && !collapsed && <div className="px-2.5 pb-1 pt-2 text-[12px] font-semibold text-muted">{g.title}</div>}
            {g.title && collapsed && <div className="mx-3 my-2 h-px bg-line" />}
            {g.items.map((it) => (
              <NavLink key={it.to} to={it.to} end title={it.label}
                className={({ isActive }) => clsx('flex items-center gap-3 rounded-xl px-2.5 py-[7px] text-[15px] transition',
                  isActive ? 'bg-nav-active font-semibold text-accent-strong' : 'text-fg/85 hover:bg-surface-2', collapsed && 'justify-center')}>
                <it.icon size={17} strokeWidth={2} />
                {!collapsed && <span className="flex-1">{it.label}</span>}
                {!collapsed && it.premium && !premium && <Lock size={12} className="text-muted" />}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className={clsx('m-2.5 flex items-center gap-2 rounded-2xl bg-surface-2 p-2.5', collapsed && 'flex-col')}>
        <Link to="/settings/account" className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent-soft font-bold text-xs text-accent-strong">
            {user ? user.name.slice(0, 2).toUpperCase() : <User size={15} />}
            {user && <span className={clsx('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface-2', syncDot)} />}
          </div>
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold">{user ? user.name : 'Masuk / Akun'}</div>
              <div className="truncate text-xs text-muted">
                {user
                  ? syncStatus === 'syncing' || syncStatus === 'pending'
                    ? 'Menyinkronkan...'
                    : 'Tersinkronisasi'
                  : plan.tier === 'lifetime'
                    ? 'Lifetime'
                    : EARLY_ACCESS
                      ? 'Early Access'
                      : 'Paket Free'}
              </div>
            </div>
          )}
        </Link>
        <Link to="/settings/sync" className="text-muted hover:text-fg" title="Sinkronisasi">
          <Bell size={16} className="hidden" />
        </Link>
        <Link to="/settings/notifications" className="text-muted hover:text-fg"><Bell size={16} /></Link>
        <Link to="/settings" className="text-muted hover:text-fg"><Gear size={16} /></Link>
      </div>
    </aside>
  );
}

function MobileDock() {
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  useEffect(() => setDrawer(false), [loc.pathname]);
  return (
    <>
      <div className="fixed inset-x-0 bottom-4 z-40 flex items-center justify-center gap-4 md:hidden">
        <button onClick={() => setDrawer(true)} className="grid h-12 w-12 place-items-center rounded-full bg-surface shadow-lg"><CreditCard size={20} /></button>
        <AddMenu up />
        <Link to="/overview" className="grid h-12 w-12 place-items-center rounded-full bg-surface shadow-lg"><LayoutGrid size={20} /></Link>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 md:hidden" onClick={() => setDrawer(false)}>
          <div className="sheet-in absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-[28px] bg-surface p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><Logo /><button onClick={() => setDrawer(false)}><X /></button></div>
            {NAV.slice(1).map((g) => (
              <div key={g.title} className="mb-3">
                <div className="mb-1 text-xs font-semibold text-muted">{g.title}</div>
                <div className="grid grid-cols-2 gap-2">
                  {g.items.map((it) => (
                    <NavLink key={it.to} to={it.to} end className={({ isActive }) => clsx('flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm', isActive ? 'bg-nav-active text-accent-strong' : 'bg-surface-2')}>
                      <it.icon size={16} />{it.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            ))}
            <Link to="/settings" className="mt-2 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm"><Gear size={16} />Pengaturan</Link>
          </div>
        </div>
      )}
    </>
  );
}

function UpgradeModal() {
  const { upgrade, upgradeFeature, hideUpgrade } = useUI();
  if (!upgrade) return null;
  const text = upgrade === 'feature'
    ? `${upgradeFeature ?? 'Fitur ini'} adalah bagian dari Premium.`
    : `Paket Free dibatasi ${FREE_LIMITS[upgrade]} ${LIMIT_LABEL[upgrade]}. Upgrade untuk tanpa batas.`;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/30 p-4" onClick={hideUpgrade}>
      <div className="sheet-in w-full max-w-sm rounded-[28px] bg-surface p-6 text-center" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent-strong"><Sparkles size={22} /></div>
        <h3 className="text-lg font-semibold">AMC Premium</h3>
        <p className="mt-1 text-muted">{text}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button className="btn-ghost" onClick={hideUpgrade}>Nanti</button>
          <Link to="/pricing" className="btn-primary" onClick={hideUpgrade}>Lihat Premium</Link>
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  useTheme();
  useSyncEngine();
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);
  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className={clsx('px-4 pb-28 pt-5 transition-all md:pb-10 md:pr-6', collapsed ? 'md:pl-[96px]' : 'md:pl-[264px]')}>
        <div className="mx-auto max-w-[1180px]"><Outlet /></div>
      </main>
      <MobileDock />
      <SheetHost />
      <UpgradeModal />
    </div>
  );
}
