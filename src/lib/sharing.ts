import { shared, blank, ledger, type Packed, type Ledger } from './workspaces.ts';

// A partner only receives the shared ledger. Never return owner preferences or private metadata.
export type Snapshot = Packed & { autoCursor?: number; partnerCursor?: number; sharedPersonal?: boolean };
export function partnerView(data: Snapshot) {
  const source = data.sharedPersonal ? data : data.spaces?.find((b) => b.id === 'shared');
  return { ...ledger((source ?? {}) as Ledger), space: shared, spaces: [], autoCursor: data.partnerCursor ?? 0 };
}
export function partnerWrite(data: Snapshot, patch: Snapshot): Snapshot {
  const next = {
    ...blank(shared, []),
    ...Object.fromEntries(Object.entries(ledger(patch as Ledger)).filter(([, v]) => v != null)),
  };
  const partnerCursor = Math.max(data.partnerCursor ?? 0, patch.autoCursor ?? 0);
  if (data.sharedPersonal) return { ...data, ...ledger(next), partnerCursor };
  return { ...data, spaces: [...(data.spaces ?? []).filter((b) => b.id !== 'shared'), next], partnerCursor };
}
