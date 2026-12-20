import { WorkspaceBar } from './Workspaces';
import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, BellRing, Plus, RefreshCw, Settings as Gear, User, X, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { NAV } from '../lib/nav';
import { useStore } from '../lib/store';
import { useAuthSync, useSyncEngine } from '../lib/sync';
import { useUI } from '../lib/ui';
import { useViewport, useVisualViewport } from '../lib/viewport';
import { FREE_LIMITS, LIMIT_LABEL } from '../lib/plan';
import { useAutoNotif } from '../lib/autoNotif';
import { Logo } from './ui';
import { SheetHost } from './forms';
import { MangaClickFX, MangaToastHost, useToast } from './MangaFX';
import { PullToRefreshIndicator, usePullToRefresh } from './PullToRefresh';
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

/** Halaman layar penuh: bilah atas & navigasi bawah disembunyikan, halaman menggambar headernya sendiri. */
const IMMERSIVE_ROUTES = new Set(['/chat', '/scan']);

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

/** Block zoom-in, zoom-out (wheel, keyboard, pinch, double-tap) and non-input text selection / drag globally */
function useAppLocks() {
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        const k = e.key;
        if (k === '+' || k === '-' || k === '=' || k === '_' || k === '0' || e.code === 'Equal' || e.code === 'Minus') {
          e.preventDefault();
        }
        // Block Ctrl+A selecting UI text outside form inputs
        if ((k === 'a' || k === 'A') && !isEditable(e.target)) {
          e.preventDefault();
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };

    let lastTouchEnd = 0;
    const onTouchEnd = (e: TouchEvent) => {
      const now = Date.now();
      if (now - lastTouchEnd <= 300 && !isEditable(e.target)) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    };

    const onGesture = (e: Event) => {
      e.preventDefault();
    };

    const onSelectStart = (e: Event) => {
      if (!isEditable(e.target)) e.preventDefault();
    };

    const onDragStart = (e: Event) => {
      if (!isEditable(e.target)) e.preventDefault();
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown, { passive: false });
    document.addEventListener('touchstart', onTouchStart, { passive: false });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('gesturestart', onGesture, { passive: false });
    document.addEventListener('gesturechange', onGesture, { passive: false });
    document.addEventListener('gestureend', onGesture, { passive: false });
    document.addEventListener('selectstart', onSelectStart);
    document.addEventListener('dragstart', onDragStart);

    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('gesturestart', onGesture);
      document.removeEventListener('gesturechange', onGesture);
      document.removeEventListener('gestureend', onGesture);
      document.removeEventListener('selectstart', onSelectStart);
      document.removeEventListener('dragstart', onDragStart);
    };
  }, []);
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
    { label: 'Catat Manual Cepat', k: 'quick' as const, icon: SvgPlusCircle },
    { label: 'Tambah Kartu', k: 'card' as const, icon: SvgWallet },
    { label: 'Tambah Tagihan', k: 'bill' as const, icon: SvgBills },
    { label: 'Tambah Aset', k: 'asset' as const, icon: SvgAssets },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Menu tambah"
        className={up ? 'scan-fab grid h-14 w-14 place-items-center rounded-full' : 'icon-btn'}
      >
        <Plus size={up ? 24 : 18} />
      </button>
      {open && (
        <div
          className={clsx(
            'manga-panel-in manga-panel absolute z-40 w-60 rounded-2xl bg-surface p-1.5',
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

/** Compact portrait top bar with Mascot brand, account sync pill, refresh, notifications & settings */
function AppTopBar({ onRefresh, refreshing }: { onRefresh: () => void; refreshing: boolean }) {
  const user = useAuthSync((s) => s.user);
  const syncStatus = useAuthSync((s) => s.status);
  const reviewCount = useAutoNotif((s) => s.reviewCount);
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
    <header className="z-20 flex shrink-0 items-center justify-between border-b border-line bg-surface px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <Link to="/overview">
        <Logo />
      </Link>
      <div className="flex items-center gap-1.5">
        <Link
          to="/settings/account"
          className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2 py-1 pl-1.5 pr-2.5 text-xs font-bold text-fg hover:border-accent"
          title="Akun & Sinkronisasi"
        >
          <span className="relative grid h-6 w-6 place-items-center rounded-full bg-accent-soft text-[11px] font-extrabold text-accent-strong">
            {user ? user.name.slice(0, 2).toUpperCase() : <User size={13} />}
            {user && <span className={clsx('absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-surface-2', syncDot)} />}
          </span>
          <span className="max-w-[84px] truncate">{user ? user.name : 'Masuk'}</span>
        </Link>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="icon-btn !h-9 !w-9"
          aria-label="Muat ulang halaman"
        >
          <RefreshCw size={15} className={clsx(refreshing && 'ptr-icon-spin')} aria-hidden="true" />
        </button>
        <Link
          to="/auto-notif"
          className="icon-btn relative !h-9 !w-9"
          aria-label={reviewCount > 0 ? `Auto-Catat Notifikasi, ${reviewCount} perlu konfirmasi` : 'Auto-Catat Notifikasi'}
        >
          <Bell size={16} />
          {reviewCount > 0 && (
            <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white dark:text-slate-950">
              {reviewCount > 9 ? '9+' : reviewCount}
            </span>
          )}
        </Link>
        <Link to="/settings" className="icon-btn !h-9 !w-9" aria-label="Pengaturan">
          <Gear size={16} />
        </Link>
      </div>
    </header>
  );
}

/**
 * Navigasi bawah 5 slot. Bilah ini bagian dari alur kolom (bukan overlay), jadi konten paling
 * bawah tidak pernah tertutup. Disembunyikan selama keyboard terbuka agar form mendapat ruang penuh.
 */
function FintechBottomNav() {
  const [drawer, setDrawer] = useState(false);
  const keyboardOpen = useViewport((s) => s.keyboardOpen);
  const openSheet = useUI((s) => s.open);
  const loc = useLocation();

  useEffect(() => setDrawer(false), [loc.pathname]);

  const isOverview = loc.pathname === '/overview';
  const isSpending = loc.pathname.startsWith('/spending') || loc.pathname === '/budget';
  const isCards =
    loc.pathname === '/cards' ||
    loc.pathname === '/credit-cards' ||
    loc.pathname === '/debit' ||
    loc.pathname === '/other' ||
    loc.pathname === '/rewards' ||
    loc.pathname === '/forecast';

  const navItemCls = (active: boolean) =>
    clsx(
      'flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-semibold leading-none transition-colors',
      active ? 'text-accent-strong' : 'text-muted hover:text-fg',
    );
  const navIconCls = (active: boolean) =>
    clsx('grid h-7 w-12 place-items-center rounded-full transition-colors', active && 'bg-accent-soft');

  return (
    <>
      {!keyboardOpen && (
        <nav aria-label="Navigasi utama" className="amc-bottomnav">
          <div className="amc-measure grid h-[62px] grid-cols-5 px-1">
            <Link to="/overview" className={navItemCls(isOverview)} aria-current={isOverview ? 'page' : undefined}>
              <span className={navIconCls(isOverview)}><SvgHome size={21} active={isOverview} /></span>
              Beranda
            </Link>
            <Link to="/spending" className={navItemCls(isSpending)} aria-current={isSpending ? 'page' : undefined}>
              <span className={navIconCls(isSpending)}><SvgReceiptList size={21} active={isSpending} /></span>
              Transaksi
            </Link>
            <Link to="/scan" aria-label="Foto atau Scan Struk" className="relative flex flex-col items-center justify-end pb-[9px] text-[11px] font-semibold leading-none text-fg">
              <span className="scan-fab absolute -top-5 grid h-[58px] w-[58px] place-items-center rounded-full">
                <SvgScanReceipt size={25} />
              </span>
              Scan
            </Link>
            <Link to="/cards" className={navItemCls(isCards)} aria-current={isCards ? 'page' : undefined}>
              <span className={navIconCls(isCards)}><SvgWallet size={21} active={isCards} /></span>
              Kartu
            </Link>
            <button type="button" onClick={() => setDrawer(true)} className={navItemCls(drawer)} aria-expanded={drawer}>
              <span className={navIconCls(drawer)}><SvgMenuGrid size={21} active={drawer} /></span>
              Menu
            </button>
          </div>
        </nav>
      )}

      {/* Laci menu: semua fitur */}
      {drawer && (
        <div className="fixed inset-0 z-50 bg-sky-950/30 backdrop-blur-[2px]" onClick={() => setDrawer(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu semua fitur"
            data-scroll-area
            className="sheet-in amc-measure absolute inset-x-0 bottom-0 max-h-[88%] overflow-y-auto overscroll-contain rounded-t-[24px] border-t border-line bg-surface px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div data-sticky-header className="sticky top-0 z-10 -mx-4 mb-3 flex items-center justify-between bg-surface px-4 pb-2 pt-4">
              <span className="text-lg font-bold">Semua fitur</span>
              <button onClick={() => setDrawer(false)} className="icon-btn" aria-label="Tutup menu">
                <X size={18} />
              </button>
            </div>
            <div className="mb-5 grid grid-cols-4 gap-2">
              {[
                { label: 'Catat Manual', icon: <SvgPlusCircle size={22} />, onClick: () => { setDrawer(false); openSheet('quick'); } },
                { label: 'Chat Catat', icon: <SvgChatSpark size={22} />, to: '/chat' },
                { label: 'Scan Struk', icon: <SvgScanReceipt size={22} />, to: '/scan' },
                { label: 'Auto-Notif', icon: <BellRing size={21} />, to: '/auto-notif' },
              ].map((q) => {
                const body = (
                  <>
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent-strong">{q.icon}</span>
                    <span className="text-center text-[12px] font-semibold leading-tight">{q.label}</span>
                  </>
                );
                const cls = 'flex flex-col items-center gap-1.5 rounded-2xl py-1';
                return q.to
                  ? <Link key={q.label} to={q.to} className={cls}>{body}</Link>
                  : <button key={q.label} type="button" onClick={q.onClick} className={cls}>{body}</button>;
              })}
            </div>
            {NAV.slice(1).map((g) => (
              <div key={g.title} className="mb-3">
                <div className="mb-2 text-[13px] font-bold text-muted">{g.title}</div>
                <div className="grid grid-cols-2 gap-2">
                  {g.items.map((it) => (
                    <NavLink
                      key={it.to}
                      to={it.to}
                      end
                      className={({ isActive }) =>
                        clsx(
                          'flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold',
                          isActive ? 'border-accent bg-nav-active text-accent-strong' : 'border-transparent bg-surface-2',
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

/** Beri tahu saat transaksi dari notifikasi HP baru saja masuk. */
function useAutoNotifToast() {
  const n = useAutoNotif((s) => s.justAdded);
  const toast = useToast((s) => s.push);
  useEffect(() => {
    if (n === 0) return;
    toast(n === 1 ? '1 transaksi baru dari notifikasi' : `${n} transaksi baru dari notifikasi`, { badge: 'AUTO', tone: 'sky' });
    useAutoNotif.getState().clearAnnounce();
  }, [n, toast]);
}

export default function Layout() {
  const scope = useAuthSync(s=>s.user?.sharedVaultId??'local')+':'+useStore(s=>s.active.id);
  useAutoNotifToast();
  useTheme();
  useSyncEngine();
  useAppLocks();
  useVisualViewport();
  const scrollRef = useRef<HTMLElement>(null);
  const loc = useLocation();
  const immersive = IMMERSIVE_ROUTES.has(loc.pathname);
  const isChat = loc.pathname === '/chat';
  const keyboardOpen = useViewport((s) => s.keyboardOpen);
  const ptr = usePullToRefresh(scrollRef, { disabled: immersive || isChat || keyboardOpen });

  // Reset scroll to top on route change
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [loc.pathname]);

  return (
    <div className="amc-shell">
      <div className="amc-stage">
        {!immersive && <AppTopBar onRefresh={() => void ptr.triggerRefresh()} refreshing={ptr.refreshing} />}
        {!immersive && <WorkspaceBar />}
        {!immersive && <PullToRefreshIndicator pullPx={ptr.pullPx} pulling={ptr.pulling} ready={ptr.ready} refreshing={ptr.refreshing} />}
        {isChat ? (
          // Chat mengatur sendiri header, daftar pesan, dan kolom ketik setinggi layar
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <Outlet key={scope} />
          </main>
        ) : (
          <main
            ref={scrollRef}
            data-scroll-area
            className={clsx(
              'amc-scroll px-4',
              immersive
                ? 'pb-[max(1.5rem,env(safe-area-inset-bottom))]'
                : 'pb-10 pt-4', // 2.5rem: ruang untuk tombol Scan yang menonjol di atas bilah navigasi
            )}
          >
            <Outlet key={scope} />
          </main>
        )}
        {!immersive && <FintechBottomNav />}
        <SheetHost />
        <UpgradeModal />
        <MangaToastHost />
      </div>
      <MangaClickFX />
    </div>
  );
}
