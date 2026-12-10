import type { SVGProps } from 'react';

export interface SvgIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
  active?: boolean;
}

const base = (size = 22) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.1,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

/** Beranda / Ringkasan */
export function SvgHome({ size = 22, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path
        d="M3.5 10.6 12 3.5l8.5 7.1V19a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2v-8.4Z"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.18 : 0}
      />
      <path d="M9.2 21v-6.2a1.2 1.2 0 0 1 1.2-1.2h3.2a1.2 1.2 0 0 1 1.2 1.2V21" />
    </svg>
  );
}

/** Dompet / Kartu */
export function SvgWallet({ size = 22, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <rect
        x="2.5"
        y="5.5"
        width="19"
        height="13.5"
        rx="3.2"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.18 : 0}
      />
      <path d="M2.5 10h19" />
      <path d="M15.5 14.5h3" />
      <circle cx="7" cy="14.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Pengeluaran / Daftar Transaksi */
export function SvgReceiptList({ size = 22, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path
        d="M5 3.5h14a1 1 0 0 1 1 1v16l-2.6-1.8L14.7 20.5 12 18.7l-2.7 1.8-2.7-1.8L4 20.5v-16a1 1 0 0 1 1-1Z"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.18 : 0}
      />
      <path d="M8.5 8.5h7" />
      <path d="M8.5 12.2h7" />
      <path d="M8.5 15.8h4" />
    </svg>
  );
}

/** Ikon Utama Tengah: Scan / Foto Struk dengan bingkai bidik + garis laser */
export function SvgScanReceipt({ size = 26, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.2} {...props}>
      {/* 4 sudut viewfinder */}
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8" />
      <path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8" />
      <path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16" />
      <path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
      {/* Mini struk di dalam viewfinder */}
      <path
        d="M8.5 7.5h7v9l-1.75-1.1L12 16.5l-1.75-1.1L8.5 16.5v-9Z"
        fill="currentColor"
        fillOpacity={0.2}
        strokeWidth={1.7}
      />
      {/* Garis laser pemindai */}
      <path d="M3 12h18" strokeWidth={2.4} />
    </svg>
  );
}

/** Ikon Chat Transaksi AI (Speech Bubble Komik + Sparkle) */
export function SvgChatSpark({ size = 22, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path
        d="M4.5 6.5A3.5 3.5 0 0 1 8 3h8a3.5 3.5 0 0 1 3.5 3.5v6A3.5 3.5 0 0 1 16 16h-4.6L7 20v-4H8a3.5 3.5 0 0 1-3.5-3.5v-6Z"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.18 : 0}
      />
      {/* Comic 4-point spark di tengah */}
      <path
        d="M12 6.4l.75 2.15L14.9 9.3l-2.15.75L12 12.2l-.75-2.15-2.15-.75 2.15-.75L12 6.4Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

/** Menu Grid (Semua Fitur) */
export function SvgMenuGrid({ size = 22, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.2 : 0} />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.2 : 0} />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.2 : 0} />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.2 : 0} />
    </svg>
  );
}

/** Kamera Foto */
export function SvgCamera({ size = 20, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-2h5.2l1.3 2h1.6A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5v-9Z" />
      <circle cx="12" cy="13" r="3.5" fill="currentColor" fillOpacity={0.14} />
      <circle cx="17.2" cy="9.2" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Galeri / Upload Gambar */
export function SvgGallery({ size = 20, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <rect x="3.5" y="4" width="17" height="16" rx="2.8" />
      <circle cx="9" cy="9.5" r="1.6" fill="currentColor" stroke="none" />
      <path d="m4.5 17 4.4-4.2a1.4 1.4 0 0 1 2 0l2.1 2 2.4-2.3a1.4 1.4 0 0 1 2 0L20 15" />
    </svg>
  );
}

/** Mikrofon Voice Input */
export function SvgMic({ size = 20, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <rect
        x="9"
        y="3"
        width="6"
        height="11"
        rx="3"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.25 : 0}
      />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21" />
      <path d="M8.5 21h7" />
    </svg>
  );
}

/** Kirim Pesan */
export function SvgSend({ size = 20, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path
        d="M21 3.5 10.2 14.3"
      />
      <path
        d="m21 3.5-6.8 17.5-3.9-7.1L3 10.2 21 3.5Z"
        fill="currentColor"
        fillOpacity={0.18}
      />
    </svg>
  );
}

/** Auto-Detect / Tongkat Ajaib AI */
export function SvgWand({ size = 18, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M15 4V2M15 10V8M10 6H8M22 6h-2M19 2.8l-1.2 1.2M11 2.8l1.2 1.2" />
      <path d="m3 21 10.5-10.5a1.6 1.6 0 0 1 2.26 2.26L5.26 23.26" />
      <path d="m11.5 9.5 3 3" />
    </svg>
  );
}

/** Pisah Item (Split Receipt) */
export function SvgSplit({ size = 18, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M16 3h5v5" />
      <path d="M8 3H3v5" />
      <path d="M12 21v-7.5a4 4 0 0 0-1.17-2.83L3.5 3.5" />
      <path d="m15 10.5 5.5-7" />
    </svg>
  );
}

/** Comic Starburst Badge */
export function SvgSparkBurst({ size = 18, ...props }: SvgIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 1.5 14.3 7l5.8-1.4-2.8 5.2L22 14l-5.7 1.8.8 5.9-5.1-3-5.1 3 .8-5.9L2 14l4.7-3.2L3.9 5.6 9.7 7 12 1.5Z" />
    </svg>
  );
}

/** Comic Check Stamp */
export function SvgCheckStamp({ size = 18, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity={0.16} />
      <path d="m8.2 12.2 2.6 2.6 5.2-5.4" strokeWidth={2.5} />
    </svg>
  );
}

/** Tambah Lingkaran */
export function SvgPlusCircle({ size = 20, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity={0.14} />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

/** Tagihan */
export function SvgBills({ size = 20, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <rect x="4" y="3" width="16" height="18" rx="2.5" fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.18 : 0} />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  );
}

/** Aset / Grafik Naik */
export function SvgAssets({ size = 20, active, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M4 19h16" />
      <path d="M5 15l4.5-4.5 3.5 3 6-7" />
      <path d="M15 6.5h4v4" />
      {active && <circle cx="19" cy="6.5" r="1.5" fill="currentColor" stroke="none" />}
    </svg>
  );
}

/** Hapus / Trash */
export function SvgTrash({ size = 16, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M4 6.5h16" />
      <path d="M9.5 4h5" />
      <path d="M6.5 6.5 7.4 19a2 2 0 0 0 2 1.8h5.2a2 2 0 0 0 2-1.8l.9-12.5" />
      <path d="M10 10.5v6M14 10.5v6" />
    </svg>
  );
}

/** Ulang / Refresh */
export function SvgRefresh({ size = 17, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M20 12a8 8 0 1 1-2.3-5.65L20 8.5" />
      <path d="M20 4v4.5h-4.5" />
    </svg>
  );
}

/** Undo / Batalkan */
export function SvgUndo({ size = 16, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M9 7H4v5" />
      <path d="M4 12a8 8 0 1 1 2.4 5.7" />
    </svg>
  );
}

/** Edit / Pensil */
export function SvgEdit({ size = 16, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M4 20h4.5L19.2 9.3a1.8 1.8 0 0 0 0-2.55L17.25 4.8a1.8 1.8 0 0 0-2.55 0L4 15.5V20Z" />
      <path d="m13.2 6.3 4.5 4.5" />
    </svg>
  );
}

/** Tag / Label */
export function SvgTag({ size = 16, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M3.5 11.2V5.5a2 2 0 0 1 2-2h5.7a2 2 0 0 1 1.4.58l7.3 7.3a2 2 0 0 1 0 2.83l-5.7 5.7a2 2 0 0 1-2.83 0l-7.3-7.3a2 2 0 0 1-.57-1.41Z" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Tutup / X */
export function SvgClose({ size = 18, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

/** Ceklis */
export function SvgCheck({ size = 18, ...props }: SvgIconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.5} {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
