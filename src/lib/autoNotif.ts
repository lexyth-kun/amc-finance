import { create } from 'zustand';

/** Status ringan Auto-Catat untuk lonceng di bilah atas. Isi halamannya dimuat di pages/AutoNotif.tsx. */
interface AutoNotifState {
  reviewCount: number;
  /** Jumlah transaksi otomatis yang baru masuk dan belum diberitahukan lewat toast. */
  justAdded: number;
  announce: (n: number) => void;
  clearAnnounce: () => void;
}

export const useAutoNotif = create<AutoNotifState>((set) => ({
  reviewCount: 0,
  justAdded: 0,
  announce: (n) => set((s) => ({ justAdded: s.justAdded + n })),
  clearAnnounce: () => set({ justAdded: 0 }),
}));
