import { useId } from 'react';

export function Donut({ data, size = 200, thickness = 26, center }: { data: { value: number; color: string }[]; size?: number; thickness?: number; center?: React.ReactNode }) {
  const total = data.reduce((a, b) => a + b.value, 0) || 1;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thickness} />
        {data.map((d, i) => {
          const len = (d.value / total) * c;
          const el = (
            <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color} strokeWidth={thickness}
              strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-offset} strokeLinecap="butt" />
          );
          offset += len;
          return el;
        })}
      </svg>
      {center && <div className="absolute inset-0 grid place-items-center text-center">{center}</div>}
    </div>
  );
}

export function AreaChart({ values, height = 90, color = 'var(--accent)' }: { values: number[]; height?: number; color?: string }) {
  const id = useId();
  const w = 300;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [values.length === 1 ? w : (i / (values.length - 1)) * w, height - (v / max) * (height - 8) - 4]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function Bars({ values, labels, height = 120, highlight }: { values: number[]; labels?: string[]; height?: number; highlight?: number }) {
  const max = Math.max(...values, 1);
  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {values.map((v, i) => (
          <div key={i} className="flex-1 rounded-t-md transition-all"
            style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: i === highlight ? 'var(--accent-strong)' : v ? 'var(--accent)' : 'var(--surface-2)' }} />
        ))}
      </div>
      {labels && (
        <div className="mt-1.5 flex gap-[3px] text-[11px] text-muted">
          {labels.map((l, i) => <div key={i} className="flex-1 text-center">{l}</div>)}
        </div>
      )}
    </div>
  );
}

/** Each day of the month is one square — heavy days stand out. */
export function MonthHeatmap({ values, firstWeekday }: { values: number[]; firstWeekday: number }) {
  const max = Math.max(...values, 1);
  const cells: (number | null)[] = [...Array(firstWeekday).fill(null), ...values];
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {['M', 'S', 'S', 'R', 'K', 'J', 'S'].map((d, i) => <div key={i} className="text-center text-[11px] text-muted">{d}</div>)}
      {cells.map((v, i) => (
        <div key={i} className="aspect-square rounded-md" title={v != null ? String(v) : ''}
          style={{ background: v == null ? 'transparent' : v === 0 ? 'var(--surface-2)' : `color-mix(in srgb, var(--accent) ${20 + (v / max) * 80}%, transparent)` }} />
      ))}
    </div>
  );
}

export function YearHeatmap({ months }: { months: { label: string; days: number[] }[] }) {
  const max = Math.max(1, ...months.flatMap((m) => m.days));
  return (
    <div className="grid grid-cols-4 gap-4 sm:grid-cols-6">
      {months.map((m) => (
        <div key={m.label}>
          <div className="mb-1 text-[11px] text-muted">{m.label}</div>
          <div className="grid grid-cols-7 gap-[2px]">
            {m.days.map((v, i) => (
              <div key={i} className="aspect-square rounded-[3px]"
                style={{ background: v === 0 ? 'var(--surface-2)' : `color-mix(in srgb, var(--accent) ${20 + (v / max) * 80}%, transparent)` }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
