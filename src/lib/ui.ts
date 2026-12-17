import { create } from 'zustand';
import type { LimitKey } from './plan';

export type SheetKind =
  | 'tx' | 'quick' | 'category' | 'quickAdd' | 'card' | 'bill' | 'asset' | 'goal' | 'mortgage' | 'installment'
  | 'receivable' | 'borrowed' | 'budget' | 'editOverview';

interface UIState {
  sheet: SheetKind | null;
  editId: string | null;
  preset: Record<string, unknown>;
  upgrade: LimitKey | 'feature' | null;
  upgradeFeature: string | null;
  open: (s: SheetKind, editId?: string | null, preset?: Record<string, unknown>) => void;
  close: () => void;
  showUpgrade: (k: LimitKey | 'feature', feature?: string) => void;
  hideUpgrade: () => void;
}

export const useUI = create<UIState>((set) => ({
  sheet: null,
  editId: null,
  preset: {},
  upgrade: null,
  upgradeFeature: null,
  open: (sheet, editId = null, preset = {}) => set({ sheet, editId, preset }),
  close: () => set({ sheet: null, editId: null, preset: {} }),
  showUpgrade: (upgrade, upgradeFeature) => set({ upgrade, upgradeFeature: upgradeFeature ?? null }),
  hideUpgrade: () => set({ upgrade: null, upgradeFeature: null }),
}));
