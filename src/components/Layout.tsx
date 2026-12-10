import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Plus, Settings as Gear, User, X, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { NAV } from '../lib/nav';
import { useStore } from '../lib/store';
import { useAuthSync, useSyncEngine } from '../lib/sync';
import { useUI } from '../lib/ui';
import { FREE_LIMITS, LIMIT_LABEL } from '../lib/plan';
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

/** Target exact resolution: 1080 x 1920 px (9:16 portrait), rendered from crisp 432 x 768 logical layout (x2.5 = 1080x1920) */
const STAGE_DESIGN_W = 432;
const STAGE_DESIGN_H = 768;
const STAGE_MAX_W = 1080;
const STAGE_MAX_H = 1920;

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

/**
 * Compute stage sizing targeting 1080x1920 (432x768 @ 2.5x):
 * - On tall portrait / mobile screens (aspect taller than 9:16), fill 100% width & 100% height (zero top/bottom gaps).
 * - On exact 1080x1920 screens, render exact 1080x1920 px.
 * - On landscape/desktop screens, center an exact 9:16 (up to 1080x1920 px) portrait frame filling full height.
 */
function useStageScale() {
  const calc = () => {
    const vw = window.visualViewport?.width || window.innerWidth || STAGE_MAX_W;
    const vh = window.visualViewport?.height || window.innerHeight || STAGE_MAX_H;
    const maxScale = STAGE_MAX_W / STAGE_DESIGN_W; // 2.5 => 1080px wide

    const isTallPortrait = vh / vw >= STAGE_DESIGN_H / STAGE_DESIGN_W;
    if (isTallPortrait && vw <= STAGE_MAX_W) {
      // Mobile / tall portrait: fill full screen edge-to-edge vertically & horizontally (no top/bottom blank bars)
      const scale = Math.min(vw / STAGE_DESIGN_W, maxScale);
      const innerH = Math.max(STAGE_DESIGN_H, vh / scale);
      return {
        scale,
        innerH,
        outerW: vw,
        outerH: vh,
        isFullBleed: true,
      };
    }

    const scale = Math.min(vw / STAGE_DESIGN_W, vh / STAGE_DESIGN_H, maxScale);
    return {
      scale,
      innerH: STAGE_DESIGN_H,
      outerW: Math.round(STAGE_DESIGN_W * scale * 100) / 100,
      outerH: Math.round(STAGE_DESIGN_H * scale * 100) / 100,
      isFullBleed: false,
    };
  };

  const [metrics, setMetrics] = useState(calc);

  useEffect(() => {
    const update = () => setMetrics(calc());
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return metrics;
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
        className={up ? 'scan-fab grid h-14 w-14 place-items-center rounded-full' : 'icon-btn'}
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

/** Compact portrait top bar with Mascot brand, account sync pill, notifications & settings */
function AppTopBar() {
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
    <header className="z-20 flex shrink-0 items-center justify-between border-b-[1.5px] border-line/80 bg-surface/95 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-md">
      <Link to="/overview">
        <Logo />
      </Link>
      <div className="flex items-center gap-1.5">
        <Link
          to="/settings/account"
          className="flex items-center gap-1.5 rounded-full border border-line bg-surface-2 py-1 pl-1.5 pr-2.5 text-xs font-bold text-fg hover:border-accent"
          title="Akun & Sinkronisasi"
        >
          <span className="relative grid h-6 w-6 place-items-center rounded-full bg-accent-soft text-[10px] font-extrabold text-accent-strong">
            {user ? user.name.slice(0, 2).toUpperCase() : <User size={13} />}
            {user && <span className={clsx('absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-surface-2', syncDot)} />}
          </span>
          <span className="max-w-[84px] truncate">{user ? user.name : 'Masuk'}</span>
        </Link>
        <Link to="/settings/notifications" className="icon-btn !h-8 !w-8" title="Notifikasi">
          <Bell size={15} />
        </Link>
        <Link to="/settings" className="icon-btn !h-8 !w-8" title="Pengaturan">
          <Gear size={15} />
        </Link>
      </div>
    </header>
  );
}

/**
 * Modern Fintech 5-Slot Bottom Navigation Bar pinned inside the 1080x1920 portrait stage,
 * with elevated Manga/Comic Center Scan Struk FAB + pure SVG icons.
 */
function FintechBottomNav() {
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();

  useEffect(() => setDrawer(false), [loc.pathname]);

  const isScanActive = loc.pathname === '/scan';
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
      'group relative flex flex-col items-center justify-center gap-0.5 rounded-2xl px-1.5 py-1.5 text-[11px] font-bold transition-all',
      active ? 'text-accent-strong' : 'text-muted hover:text-fg',
    );

  return (
    <>
      <nav aria-label="Navigasi utama" className="absolute inset-x-0 bottom-0 z-40 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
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

          {/* Slot 4: Kartu */}
          <Link to="/cards" className={navItemCls(isCards)}>
            <span className={clsx('grid h-7 w-7 place-items-center rounded-xl', isCards && 'manga-nav-active-icon bg-accent-soft')}>
              <SvgWallet size={20} active={isCards} />
            </span>
            <span>Kartu</span>
          </Link>

          {/* Slot 5: Menu (All 24 features drawer) */}
          <button type="button" onClick={() => setDrawer(true)} className={navItemCls(drawer)}>
            <span className={clsx('grid h-7 w-7 place-items-center rounded-xl', drawer && 'manga-nav-active-icon bg-accent-soft')}>
              <SvgMenuGrid size={20} active={drawer} />
            </span>
            <span>Menu</span>
          </button>
        </div>
      </nav>

      {/* Full Feature Drawer inside the 1080x1920 stage */}
      {drawer && (
        <div className="fixed inset-0 z-50 bg-sky-950/30 backdrop-blur-[2px]" onClick={() => setDrawer(false)}>
          <div
            className="sheet-in manga-panel absolute inset-x-0 bottom-0 max-h-[84%] overflow-y-auto rounded-t-[28px] bg-surface p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <Logo />
              <button onClick={() => setDrawer(false)} className="icon-btn" aria-label="Tutup menu">
                <X size={18} />
              </button>
            </div>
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
  useAppLocks();
  const { scale, innerH, outerW, outerH, isFullBleed } = useStageScale();
  const scrollRef = useRef<HTMLElement>(null);
  const loc = useLocation();

  // Reset scroll to top on route change
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [loc.pathname]);

  return (
    <div className="amc-viewport-shell">
      <div
        className={clsx('amc-stage-outer', isFullBleed && '!shadow-none')}
        style={{ width: `${outerW}px`, height: `${outerH}px` }}
        data-target-resolution="1080x1920"
      >
        <div
          className="amc-stage-inner"
          style={{
            height: `${innerH}px`,
            transform: `scale(${scale})`,
            ['--stage-h' as string]: `${innerH}px`,
          }}
        >
          <AppTopBar />
          <main ref={scrollRef} className="amc-scroll px-3.5 pb-28 pt-4">
            <Outlet />
          </main>
          <FintechBottomNav />
          <SheetHost />
          <UpgradeModal />
          <MangaToastHost />
        </div>
      </div>
      {/* Keep click burst outside scaled container so clientX/clientY match pointer 1:1 */}
      <MangaClickFX />
    </div>
  );
}
