import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { RefreshCw } from 'lucide-react';
import clsx from 'clsx';
import { PULL_DEADZONE_PX, PULL_THRESHOLD_PX, dampedPull, shouldStartPull } from '../lib/pullToRefresh';
import { useToast } from './MangaFX';

/** Cek pembaruan Service Worker (dengan batas waktu singkat) lalu muat ulang halaman. */
export async function performAppRefresh(): Promise<'reloaded' | 'offline'> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'offline';
  }
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await Promise.race([
          reg.update().catch(() => undefined),
          new Promise((resolve) => window.setTimeout(resolve, 700)),
        ]);
      }
    }
  } catch {
    // Tetap lanjut muat ulang walau cek Service Worker gagal.
  }
  window.location.reload();
  return 'reloaded';
}

export function usePullToRefresh(
  scrollRef: RefObject<HTMLElement | null>,
  { disabled }: { disabled: boolean },
) {
  const [pullPx, setPullPx] = useState(0);
  const [pulling, setPulling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast((s) => s.push);

  const refreshingRef = useRef(false);
  const pullRef = useRef(0);

  const triggerRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setPullPx(54);
    const res = await performAppRefresh();
    if (res === 'offline') {
      toast('Sedang offline — sambungkan internet untuk memuat ulang', { badge: 'OFFLINE', tone: 'warn' });
      refreshingRef.current = false;
      setRefreshing(false);
      pullRef.current = 0;
      setPullPx(0);
    }
  }, [toast]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || disabled) {
      pullRef.current = 0;
      setPullPx(0);
      return;
    }

    let tracking = false;
    let active = false;
    let vibrated = false;
    let startX = 0;
    let startY = 0;

    const reset = () => {
      tracking = false;
      active = false;
      vibrated = false;
      setPulling(false);
      if (!refreshingRef.current) {
        pullRef.current = 0;
        setPullPx(0);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current) return;
      const target = e.target instanceof Element ? e.target : null;
      const inInteractiveChild = Boolean(target?.closest('input, textarea, select, [role="dialog"]'));
      const hasDialog = Boolean(document.querySelector('[role="dialog"]'));
      if (
        !shouldStartPull({
          scrollTop: el.scrollTop,
          disabled,
          hasDialog,
          touches: e.touches.length,
          inInteractiveChild,
        })
      ) {
        tracking = false;
        return;
      }
      tracking = true;
      active = false;
      vibrated = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || refreshingRef.current) return;
      if (e.touches.length !== 1) {
        reset();
        return;
      }
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      if (!active) {
        if (el.scrollTop > 1 || dy < 0) {
          tracking = false;
          return;
        }
        if (Math.abs(dx) > PULL_DEADZONE_PX && Math.abs(dx) >= dy) {
          tracking = false;
          return;
        }
        if (dy < PULL_DEADZONE_PX || dy < Math.abs(dx) * 1.35) return;
        active = true;
        setPulling(true);
      }

      if (dy <= 0) {
        pullRef.current = 0;
        setPullPx(0);
        return;
      }

      // Cegah bounce/scroll latar saat gestur tarik-refresh aktif.
      if (e.cancelable) e.preventDefault();
      const next = dampedPull(dy - PULL_DEADZONE_PX);
      pullRef.current = next;
      setPullPx(next);

      if (!vibrated && next >= PULL_THRESHOLD_PX) {
        vibrated = true;
        navigator.vibrate?.(10);
      } else if (vibrated && next < PULL_THRESHOLD_PX - 8) {
        vibrated = false;
      }
    };

    const onTouchEnd = () => {
      if (!tracking) return;
      const reached = active && pullRef.current >= PULL_THRESHOLD_PX;
      tracking = false;
      active = false;
      vibrated = false;
      setPulling(false);
      if (reached) {
        void triggerRefresh();
      } else {
        pullRef.current = 0;
        setPullPx(0);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', reset, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', reset);
    };
  }, [scrollRef, disabled, triggerRefresh]);

  return { pullPx, pulling, refreshing, ready: pullPx >= PULL_THRESHOLD_PX, triggerRefresh };
}

export function PullToRefreshIndicator({
  pullPx,
  pulling,
  ready,
  refreshing,
}: {
  pullPx: number;
  pulling: boolean;
  ready: boolean;
  refreshing: boolean;
}) {
  const visible = pullPx > 2 || refreshing;
  const progress = Math.min(1, pullPx / PULL_THRESHOLD_PX);
  const translateY = refreshing ? 12 : Math.max(-44, pullPx - 42);

  return (
    <div
      aria-hidden={!visible}
      className={clsx(
        'pointer-events-none absolute left-1/2 top-14 z-30 flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-lg',
        !pulling && 'ptr-pill',
        ready || refreshing
          ? 'border-accent bg-accent-soft text-accent-strong'
          : 'border-line bg-surface text-muted',
      )}
      style={{
        opacity: visible ? Math.min(1, refreshing ? 1 : progress * 1.15) : 0,
        transform: `translate3d(-50%, ${translateY}px, 0)`,
      }}
    >
      {refreshing ? (
        <progress aria-label="Memuat ulang" className="ptr-spinner" />
      ) : (
        <RefreshCw
          size={15}
          aria-hidden="true"
          style={{ transform: `rotate(${Math.round(progress * 240)}deg)` }}
        />
      )}
      <span>
        {refreshing ? 'Memuat ulang...' : ready ? 'Lepas untuk muat ulang' : 'Tarik untuk muat ulang'}
      </span>
    </div>
  );
}
