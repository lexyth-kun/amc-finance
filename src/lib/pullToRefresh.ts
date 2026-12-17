export const PULL_THRESHOLD_PX = 58;
export const PULL_MAX_PX = 92;
export const PULL_DEADZONE_PX = 8;

/** Kurva tarik elastis ala aplikasi mobile native, dibatasi maksimum `max` px. */
export function dampedPull(rawDy: number, max = PULL_MAX_PX): number {
  if (rawDy <= 0) return 0;
  return Math.min(max, Math.round(max * (1 - Math.exp(-rawDy / 120))));
}

/** Tentukan apakah gestur tarik-untuk-refresh boleh dimulai dari posisi sentuh awal. */
export function shouldStartPull(opts: {
  scrollTop: number;
  disabled: boolean;
  hasDialog: boolean;
  touches: number;
  inInteractiveChild?: boolean;
}): boolean {
  return !opts.disabled && !opts.hasDialog && !opts.inInteractiveChild && opts.touches === 1 && opts.scrollTop <= 1;
}
