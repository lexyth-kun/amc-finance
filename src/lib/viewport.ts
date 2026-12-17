import { useEffect } from 'react';
import { create } from 'zustand';

/**
 * Tinggi layar yang benar-benar terlihat (di atas keyboard HP).
 *
 * - `--vvh`     tinggi visual viewport dalam px, dipakai shell aplikasi & halaman chat.
 * - `--vv-top`  geseran visual viewport (iOS Safari menggeser halaman saat keyboard terbuka).
 * - `data-kb`   "open" pada <html> selama keyboard terbuka.
 *
 * Lebar TIDAK pernah dihitung dari tinggi, jadi aplikasi tidak bisa menyempit saat keyboard muncul.
 */

interface ViewportState {
  keyboardOpen: boolean;
}

export const useViewport = create<ViewportState>(() => ({ keyboardOpen: false }));

/** Penurunan tinggi minimal (px) yang dianggap keyboard, bukan bilah alamat browser. */
const KEYBOARD_MIN_PX = 120;

const EDITABLE = 'input, textarea, select, [contenteditable="true"]';
const NON_TEXT_INPUT = /^(checkbox|radio|button|submit|reset|file|range|color|image|hidden)$/;

export function isTextEntry(el: Element | null): boolean {
  if (!el || !el.matches(EDITABLE)) return false;
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUT.test(el.type);
  return true;
}

/** Pastikan kolom yang sedang diketik terlihat di dalam area gulirnya. */
function revealActiveField() {
  const el = document.activeElement;
  if (!isTextEntry(el)) return;
  const scroller = el!.closest<HTMLElement>('[data-scroll-area]');
  if (!scroller) return;
  const box = el!.getBoundingClientRect();
  const area = scroller.getBoundingClientRect();
  const header = scroller.querySelector<HTMLElement>('[data-sticky-header]')?.offsetHeight ?? 0;
  if (box.top < area.top + header + 8 || box.bottom > area.bottom - 12) {
    const delta = box.top + box.height / 2 - (area.top + header + (area.height - header) / 2);
    scroller.scrollBy({ top: delta, behavior: 'smooth' });
  }
}

export function useVisualViewport() {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    const touchLike = window.matchMedia('(pointer: coarse), (max-width: 767px)');
    let baseWidth = 0;
    let baseHeight = 0;
    let frame = 0;
    let revealTimer: ReturnType<typeof setTimeout> | undefined;

    const measure = () => {
      frame = 0;
      // Saat halaman sedang di-zoom, ukuran visual viewport bukan ukuran layar.
      if (vv && vv.scale > 1.01) return;
      const height = Math.round(vv?.height ?? window.innerHeight);
      const width = Math.round(vv?.width ?? window.innerWidth);
      const top = Math.max(0, Math.round(vv?.offsetTop ?? 0));

      root.style.setProperty('--vvh', `${height}px`);
      root.style.setProperty('--vv-top', `${top}px`);

      if (width !== baseWidth) {
        baseWidth = width;
        baseHeight = height;
      } else if (height > baseHeight) {
        baseHeight = height;
      }

      const open =
        touchLike.matches && isTextEntry(document.activeElement) && baseHeight - height >= KEYBOARD_MIN_PX;
      if (open !== useViewport.getState().keyboardOpen) {
        useViewport.setState({ keyboardOpen: open });
        root.dataset.kb = open ? 'open' : 'closed';
      }
      if (open) {
        clearTimeout(revealTimer);
        revealTimer = setTimeout(revealActiveField, 80);
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const onFocusChange = () => {
      schedule();
      clearTimeout(revealTimer);
      revealTimer = setTimeout(revealActiveField, 280);
    };

    measure();
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    document.addEventListener('focusin', onFocusChange);
    document.addEventListener('focusout', schedule);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(revealTimer);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      document.removeEventListener('focusin', onFocusChange);
      document.removeEventListener('focusout', schedule);
    };
  }, []);
}
