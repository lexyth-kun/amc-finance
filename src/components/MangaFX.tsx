import { useEffect, useState } from 'react';
import { create } from 'zustand';
import clsx from 'clsx';
import { useStore } from '../lib/store';
import { SvgCheckStamp, SvgSparkBurst } from './icons';

/* ---------------- Manga Click Spark Overlay ---------------- */

type SparkTone = 'sky' | 'success' | 'danger' | 'warn';

interface Spark {
  id: number;
  x: number;
  y: number;
  tone: SparkTone;
  rot: number;
}

const TONE_COLORS: Record<SparkTone, { main: string; sub: string }> = {
  sky: { main: '#0ea5e9', sub: '#06b6d4' },
  success: { main: '#16a34a', sub: '#4ade80' },
  danger: { main: '#ef4444', sub: '#fb7185' },
  warn: { main: '#d97706', sub: '#facc15' },
};

function detectTone(el: HTMLElement): SparkTone {
  const explicit = el.dataset.mangaTone as SparkTone | undefined;
  if (explicit && explicit in TONE_COLORS) return explicit;
  const cls = typeof el.className === 'string' ? el.className : '';
  if (/(text-danger|bg-danger|bg-red|text-red|bg-rose|text-rose)/i.test(cls)) return 'danger';
  if (/(text-success|bg-success|bg-emerald|text-emerald|bg-green)/i.test(cls)) return 'success';
  if (/(text-warn|bg-warn|bg-amber|text-amber|bg-yellow)/i.test(cls)) return 'warn';
  return 'sky';
}

export function MangaClickFX() {
  const reduceMotion = useStore((s) => s.settings.reduceMotion);
  const [sparks, setSparks] = useState<Spark[]>([]);

  useEffect(() => {
    if (reduceMotion) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) return;

    let seq = 1;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest('button, a, [role="switch"], [data-manga-fx]') as HTMLElement | null;
      if (!interactive || (interactive as HTMLButtonElement).disabled) return;

      const id = seq++;
      const tone = detectTone(interactive);
      const rot = Math.round((Math.random() - 0.5) * 44);
      setSparks((prev) => [...prev.slice(-7), { id, x: e.clientX, y: e.clientY, tone, rot }]);
      window.setTimeout(() => {
        setSparks((prev) => prev.filter((s) => s.id !== id));
      }, 430);
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [reduceMotion]);

  if (reduceMotion || sparks.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[95] overflow-hidden" aria-hidden="true">
      {sparks.map((s) => {
        const c = TONE_COLORS[s.tone];
        return (
          <div
            key={s.id}
            className="manga-spark-pop absolute"
            style={{
              left: s.x,
              top: s.y,
              transform: `translate(-50%, -50%) rotate(${s.rot}deg)`,
            }}
          >
            <svg width="58" height="58" viewBox="0 0 60 60" fill="none">
              {/* 8 comic impact lines */}
              <g stroke={c.main} strokeWidth="2.4" strokeLinecap="round">
                <line x1="30" y1="5" x2="30" y2="14" />
                <line x1="30" y1="46" x2="30" y2="55" />
                <line x1="5" y1="30" x2="14" y2="30" />
                <line x1="46" y1="30" x2="55" y2="30" />
              </g>
              <g stroke={c.sub} strokeWidth="2.1" strokeLinecap="round">
                <line x1="12" y1="12" x2="18.5" y2="18.5" />
                <line x1="41.5" y1="41.5" x2="48" y2="48" />
                <line x1="48" y1="12" x2="41.5" y2="18.5" />
                <line x1="18.5" y1="41.5" x2="12" y2="48" />
              </g>
              {/* Inner comic speed ring */}
              <circle cx="30" cy="30" r="10" stroke={c.sub} strokeWidth="1.8" strokeDasharray="4 4" opacity="0.7" />
              {/* Tiny accent comic star */}
              <path
                d="M47 19l1.3 2.5 2.7.5-2 1.9.4 2.7-2.4-1.3-2.4 1.3.4-2.7-2-1.9 2.7-.5L47 19Z"
                fill={c.main}
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Manga Action Toast ---------------- */

export interface ToastItem {
  id: number;
  badge: string;
  message: string;
  tone: SparkTone;
}

interface ToastState {
  items: ToastItem[];
  push: (message: string, opts?: { badge?: string; tone?: SparkTone }) => void;
  dismiss: (id: number) => void;
}

let toastSeq = 1;

export const useToast = create<ToastState>((set) => ({
  items: [],
  push: (message, opts) => {
    const id = toastSeq++;
    const tone = opts?.tone ?? 'success';
    const badge =
      opts?.badge ??
      (tone === 'success' ? 'DONE!' : tone === 'danger' ? 'OPS!' : tone === 'warn' ? 'INFO!' : 'ZAP!');
    set((s) => ({ items: [...s.items.slice(-2), { id, badge, message, tone }] }));
    window.setTimeout(() => {
      set((s) => ({ items: s.items.filter((x) => x.id !== id) }));
    }, 3400);
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
}));

export function MangaToastHost() {
  const { items, dismiss } = useToast();
  if (items.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => dismiss(t.id)}
          className={clsx(
            'manga-panel-in pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border-2 bg-surface px-3.5 py-2.5 text-left text-sm font-semibold shadow-[0_4px_0_rgba(14,165,233,0.32)]',
            t.tone === 'success' && 'border-emerald-500 shadow-[0_4px_0_rgba(22,163,74,0.35)]',
            t.tone === 'danger' && 'border-red-500 shadow-[0_4px_0_rgba(239,68,68,0.35)]',
            t.tone === 'warn' && 'border-amber-500 shadow-[0_4px_0_rgba(217,119,6,0.35)]',
            t.tone === 'sky' && 'border-sky-400 shadow-[0_4px_0_rgba(14,165,233,0.35)]',
          )}
        >
          <span
            className={clsx(
              'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black tracking-wider text-white',
              t.tone === 'success' && 'bg-emerald-500',
              t.tone === 'danger' && 'bg-red-500',
              t.tone === 'warn' && 'bg-amber-500',
              t.tone === 'sky' && 'bg-sky-500',
            )}
          >
            {t.tone === 'success' ? <SvgCheckStamp size={13} /> : <SvgSparkBurst size={12} />}
            {t.badge}
          </span>
          <span className="text-fg">{t.message}</span>
        </button>
      ))}
    </div>
  );
}
