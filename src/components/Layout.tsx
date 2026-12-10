import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, PanelLeft, Plus, Settings as Gear, User, X, Lock, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { NAV } from '../lib/nav';
import { useStore, useIsPremium } from '../lib/store';
import { useAuthSync, useSyncEngine } from '../lib/sync';
import { useUI } from '../lib/ui';
import { EARLY_ACCESS, FREE_LIMITS, LIMIT_LABEL } from '../lib/plan';
import { Logo } from './ui';
import { SheetHost } from './forms';
import { MangaClickFX, MangaToastHost } from './MangaFX';
import {
  SvgAssets,
  SvgBills,
  SvgChatSpark,
  SvgHome,
  SvgMenuGrid,
  SvgPlusCircle,
  SvgReceiptList,
  SvgScanReceipt,
  SvgWallet,
} from './icons';

function useTheme() {
  const { theme, textSize, reduceMotion } = useStore((s) => s.settings);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#050c14' : '#f3faff');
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
  const navigate = useNavigate();

  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const sheetItems = [
    { label: 'Tambah Transaksi', k: 'tx' as const, icon: SvgPlusCircle },
    { label: 'Tambah Kartu', k: 'card' as const, icon: SvgWallet },
    { label: 'Tambah Tagihan', k: 'bill' as const, icon: SvgBills },
    { label: 'Tambah Aset', k: 'asset' as const, icon: SvgAssets },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Menu tambah"
        className={
          up
            ? 'scan-fab grid h-14 w-14 place-items-center rounded-full'
            : 'icon-btn'
        }
      >
        <Plus size={up ? 24 : 18} />
      </button>
      {open && (
        <div
          className={clsx(
            'manga-panel-in manga-panel absolute z-40 w-56 rounded-2xl bg-surface p-1.5 shadow-xl',
            up
              ? 'bottom-16 left-1/2 -translate-x-1/2'
              : align === 'right'
                ? 'right-0 top-12'
                : 'left-1/2 top-12 -translate-x-1/2',
          )}
        >
          <button
            onClick={() => {
              setOpen(false);
              navigate('/scan');
            }}
            className="flex w-full items-center gap-2.5 rounded-xl bg-accent-soft/60 px-3 py-2.5 text-left text-[14px] font-bold text-accent-strong hover:bg-accent-soft"
          >
            <SvgScanReceipt size={17} />
            <span className="flex-1">Foto / Scan Struk</span>
            <span className="rounded-full bg-surface px-1.5 py-0.5 text-[9px] font-black">OCR</span>
          </button>
          <button
            onClick={() => {
              setOpen(false);
              navigate('/chat');
            }}
            className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-bold text-fg hover:bg-surface-2"
          >
            <SvgChatSpark size={17} className="text-accent" />
            <span className="flex-1">Catat via Chat</span>
            <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-black text-accent-strong">AI</span>
          </button>
          <div className="my-1.5 h-px bg-line/80" />
          {sheetItems.map((i) => (
            <button
              key={i.k}
              onClick={() => {
                setOpen(false);
                openSheet(i.k);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[14px] font-medium hover:bg-surface-2"
            >
              <i.icon size={16} className="text-accent" />
              {i.label}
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
    <aside
      className={clsx(
        'fixed inset-y-3 left-3 z-30 hidden flex-col rounded-[22px] border-[1.5px] border-line bg-surface shadow-[0_4px_0_var(--comic-shadow-soft),0_8px_24px_rgba(14,165,233,0.08)] transition-all md:flex',
        collapsed ? 'w-[68px]' : 'w-[232px]',
      )}
    >
      <div className={clsx('flex items-center px-4 pb-2 pt-4', collapsed ? 'flex-col gap-3' : 'justify-between')}>
        <Link to="/overview">
          <Logo compact={collapsed} />
        </Link>
        <button
          onClick={() => setSettings({ sidebarCollapsed: !collapsed })}
          className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-fg"
          title="Ciutkan sidebar"
        >
          <PanelLeft size={18} />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-2.5 pb-2">
        {NAV.map((g, gi) => (
          <div key={gi} className="mt-1">
            {g.title && !collapsed && (
              <div className="px-2.5 pb-1 pt-2 text-[12px] font-bold text-muted">{g.title}</div>
            )}
            {g.title && collapsed && <div className="mx-3 my-2 h-px bg-line" />}
            {g.items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end
                title={it.label}
                className={({ isActive }) =>
                  clsx(
                    'mb-0.5 flex items-center gap-3 rounded-xl px-2.5 py-[7px] text-[14.5px] transition-all',
                    isActive
                      ? 'border border-sky-300/80 bg-nav-active font-bold text-accent-strong shadow-[0_2px_0_var(--comic-shadow-soft)] dark:border-cyan-500/40'
                      : 'border border-transparent text-fg/85 hover:bg-surface-2 hover:translate-x-0.5',
                    collapsed && 'justify-center',
                  )
                }
              >
                <it.icon size={17} strokeWidth={2} />
                {!collapsed && <span className="flex-1">{it.label}</span>}
                {!collapsed && it.badge && (
                  <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[9.5px] font-black tracking-wide text-accent-strong">
                    {it.badge}
                  </span>
                )}
                {!collapsed && it.premium && !premium && <Lock size={12} className="text-muted" />}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className={clsx('m-2.5 flex items-center gap-2 rounded-2xl border border-line/70 bg-surface-2 p-2.5', collapsed && 'flex-col')}>
        <Link to="/settings/account" className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-sky-300/70 bg-accent-soft text-xs font-bold text-accent-strong">
            {user ? user.name.slice(0, 2).toUpperCase() : <User size={15} />}
            {user && <span className={clsx('absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface-2', syncDot)} />}
          </div>
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-bold">{user ? user.name : 'Masuk / Akun'}</div>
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
        <Link to="/settings/notifications" className="text-muted hover:text-fg" title="Notifikasi">
          <Bell size={16} />
        </Link>
        <Link to="/settings" className="text-muted hover:text-fg" title="Pengaturan">
          <Gear size={16} />
        </Link>
      </div>
    </aside>
  );
}

/**
 * Modern Fintech Bottom Navigation Bar (Mobile full-width bar + Desktop floating dock)
 * with elevated Manga/Comic Center Scan Struk FAB + pure SVG icons.
 */
function FintechBottomNav() {
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);

  useEffect(() => setDrawer(false), [loc.pathname]);

  const isScanActive = loc.pathname === '/scan';
  const isOverview = loc.pathname === '/overview';
  const isSpending = loc.pathname.startsWith('/spending') || loc.pathname === '/budget';
  const isChat = loc.pathname === '/chat';
  const isCards = loc.pathname === '/cards' || loc.pathname === '/credit-cards' || loc.pathname === '/debit' || loc.pathname === '/other';

  const navItemCls = (active: boolean) =>
    clsx(
      'group relative flex flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1.5 text-[11px] font-bold transition-all',
      active ? 'text-accent-strong' : 'text-muted hover:text-fg',
    );

  return (
    <>
      {/* 1) MOBILE FINTECH BOTTOM NAVBAR (< md) */}
      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-40 md:hidden"
      >
        <div className="mx-auto max-w-lg px-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))]">
          <div className="relative grid grid-cols-5 items-end rounded-[26px] border-[1.5px] border-sky-300/90 bg-surface/95 px-1.5 py-1.5 shadow-[0_4px_0_var(--comic-shadow),0_10px_28px_rgba(14,165,233,0.16)] backdrop-blur-md dark:border-cyan-500/40">
            {/* Slot 1: Beranda */}
            <Link to="/overview" className={navItemCls(isOverview)}>
              <span className={clsx('grid h-7 w-7 place-items-center rounded-xl', isOverview && 'manga-nav-active-icon bg-accent-soft')}>
                <SvgHome size={20} active={isOverview} />
              </span>
              <span>Beranda</span>
            </Link>

            {/* Slot 2: Transaksi */}
            <Link to="/spending" className={navItemCls(isSpending)}>
              <span className={clsx('grid h-7 w-7 place-items-center rounded-xl', isSpending && 'manga-nav-active-icon bg-accent-soft')}>
                <SvgReceiptList size={20} active={isSpending} />
              </span>
              <span>Transaksi</span>
            </Link>

            {/* Slot 3 (CENTER ELEVATED FAB): Foto / Scan Struk */}
            <div className="relative flex flex-col items-center">
              <Link
                to="/scan"
                aria-label="Foto atau Scan Struk"
                className="scan-fab -mt-7 grid h-[54px] w-[54px] place-items-center rounded-full"
              >
                {/* Rotating dashed comic aura ring */}
                <svg
                  className="scan-aura-ring pointer-events-none absolute -inset-1.5 h-[64px] w-[64px] text-sky-400/80"
                  viewBox="0 0 72 72"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="36" cy="36" r="33" stroke="currentColor" strokeWidth="1.8" strokeDasharray="5 6" />
                </svg>
                <SvgScanReceipt size={25} />
              </Link>
              <span className={clsx('mt-2 text-[11px] font-extrabold leading-none', isScanActive ? 'text-accent-strong' : 'text-fg')}>
                Scan
              </span>
            </div>

            {/* Slot 4: Chat Catat AI */}
            <Link to="/chat" className={navItemCls(isChat)}>
              <span className={clsx('relative grid h-7 w-7 place-items-center rounded-xl', isChat && 'manga-nav-active-icon bg-accent-soft')}>
                <SvgChatSpark size={20} active={isChat} />
                <span className="absolute -right-1.5 -top-1 rounded-full bg-gradient-to-r from-sky-400 to-cyan-500 px-1 text-[8px] font-black leading-tight text-white">
                  AI
                </span>
              </span>
              <span>Chat</span>
            </Link>

            {/* Slot 5: Menu (All 22+ features drawer) */}
            <button type="button" onClick={() => setDrawer(true)} className={navItemCls(drawer)}>
              <span className={clsx('grid h-7 w-7 place-items-center rounded-xl', drawer && 'manga-nav-active-icon bg-accent-soft')}>
                <SvgMenuGrid size={20} active={drawer} />
              </span>
              <span>Menu</span>
            </button>
          </div>
        </div>
      </nav>

      {/* 2) DESKTOP FLOATING FINTECH DOCK (md+) */}
      <nav
        aria-label="Navigasi cepat finansial"
        className={clsx(
          'pointer-events-none fixed bottom-4 right-0 z-30 hidden justify-center px-6 transition-all md:flex',
          collapsed ? 'left-[84px]' : 'left-[248px]',
        )}
      >
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border-[1.5px] border-sky-300/90 bg-surface/95 px-3 py-1.5 shadow-[0_4px_0_var(--comic-shadow),0_12px_30px_rgba(14,165,233,0.16)] backdrop-blur-md dark:border-cyan-500/40">
          <Link
            to="/overview"
            className={clsx(
              'flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all',
              isOverview
                ? 'bg-accent-soft text-accent-strong shadow-[0_2px_0_var(--comic-shadow-soft)]'
                : 'text-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            <SvgHome size={18} active={isOverview} className={clsx(isOverview && 'manga-nav-active-icon')} />
            <span>Beranda</span>
          </Link>

          <Link
            to="/spending"
            className={clsx(
              'flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all',
              isSpending
                ? 'bg-accent-soft text-accent-strong shadow-[0_2px_0_var(--comic-shadow-soft)]'
                : 'text-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            <SvgReceiptList size={18} active={isSpending} className={clsx(isSpending && 'manga-nav-active-icon')} />
            <span>Transaksi</span>
          </Link>

          {/* CENTER ELEVATED SCAN BUTTON */}
          <Link
            to="/scan"
            title="Foto / Scan Struk Otomatis"
            className={clsx(
              'scan-fab relative mx-2 -my-4 flex h-[58px] items-center gap-2 rounded-full px-5 font-extrabold tracking-tight',
              isScanActive && 'ring-4 ring-sky-300/50',
            )}
          >
            <SvgScanReceipt size={23} />
            <span className="text-sm">Scan Struk</span>
          </Link>

          <Link
            to="/chat"
            className={clsx(
              'relative flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all',
              isChat
                ? 'bg-accent-soft text-accent-strong shadow-[0_2px_0_var(--comic-shadow-soft)]'
                : 'text-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            <SvgChatSpark size={18} active={isChat} className={clsx(isChat && 'manga-nav-active-icon')} />
            <span>Chat Catat</span>
            <span className="rounded-full bg-gradient-to-r from-sky-400 to-cyan-500 px-1.5 py-0.5 text-[9px] font-black leading-none text-white">
              AI
            </span>
          </Link>

          <Link
            to="/cards"
            className={clsx(
              'flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all',
              isCards
                ? 'bg-accent-soft text-accent-strong shadow-[0_2px_0_var(--comic-shadow-soft)]'
                : 'text-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            <SvgWallet size={18} active={isCards} className={clsx(isCards && 'manga-nav-active-icon')} />
            <span>Dompet</span>
          </Link>
        </div>
      </nav>

      {/* Mobile Full Feature Drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 bg-sky-950/30 backdrop-blur-[2px] md:hidden" onClick={() => setDrawer(false)}>
          <div
            className="sheet-in manga-panel absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-[28px] bg-surface p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <Logo />
              <button onClick={() => setDrawer(false)} className="icon-btn" aria-label="Tutup menu">
                <X size={18} />
              </button>
            </div>
            {/* Quick Capture Cards inside drawer */}
            <div className="mb-4 grid grid-cols-2 gap-2">
              <Link
                to="/scan"
                className="flex items-center gap-2 rounded-2xl border-[1.5px] border-sky-400 bg-gradient-to-br from-sky-400 to-cyan-500 px-3.5 py-3 text-sm font-extrabold text-white shadow-[0_3px_0_#0284c7]"
              >
                <SvgScanReceipt size={19} /> Scan Struk
              </Link>
              <Link
                to="/chat"
                className="flex items-center gap-2 rounded-2xl border-[1.5px] border-sky-300 bg-accent-soft px-3.5 py-3 text-sm font-extrabold text-accent-strong shadow-[0_3px_0_var(--comic-shadow-soft)]"
              >
                <SvgChatSpark size={19} /> Chat Catat
              </Link>
            </div>
            {NAV.slice(1).map((g) => (
              <div key={g.title} className="mb-3">
                <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-muted">{g.title}</div>
                <div className="grid grid-cols-2 gap-2">
                  {g.items.map((it) => (
                    <NavLink
                      key={it.to}
                      to={it.to}
                      end
                      className={({ isActive }) =>
                        clsx(
                          'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold',
                          isActive
                            ? 'border-sky-300 bg-nav-active text-accent-strong shadow-[0_2px_0_var(--comic-shadow-soft)]'
                            : 'border-line/70 bg-surface-2',
                        )
                      }
                    >
                      <it.icon size={16} />
                      {it.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Link to="/settings/account" className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm font-semibold">
                <User size={16} className="text-accent" /> Akun & Sync
              </Link>
              <Link to="/settings" className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm font-semibold">
                <Gear size={16} className="text-accent" /> Pengaturan
              </Link>
            </div>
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
    <div className="fixed inset-0 z-[60] grid place-items-center bg-sky-950/30 p-4 backdrop-blur-[2px]" onClick={hideUpgrade}>
      <div className="sheet-in manga-panel w-full max-w-sm rounded-[28px] bg-surface p-6 text-center" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-sky-300 bg-accent-soft text-accent-strong shadow-[0_3px_0_var(--comic-shadow-soft)]">
          <Sparkles size={22} />
        </div>
        <h3 className="text-lg font-bold">AMC Premium</h3>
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
      <main className={clsx('px-4 pb-32 pt-5 transition-all md:pb-32 md:pr-6', collapsed ? 'md:pl-[96px]' : 'md:pl-[264px]')}>
        <div className="mx-auto max-w-[1180px]">
          <Outlet />
        </div>
      </main>
      <FintechBottomNav />
      <SheetHost />
      <UpgradeModal />
      <MangaToastHost />
      <MangaClickFX />
    </div>
  );
}
