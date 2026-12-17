import { describe, expect, it } from 'vitest';
import { PULL_MAX_PX, PULL_THRESHOLD_PX, dampedPull, shouldStartPull } from '../src/lib/pullToRefresh.ts';

describe('pull-to-refresh helper', () => {
  it('kurva elastis naik monoton, 0 untuk tarikan negatif, dan tak melebihi batas maksimum', () => {
    expect(dampedPull(-20)).toBe(0);
    expect(dampedPull(0)).toBe(0);
    const shortPull = dampedPull(40);
    const mediumPull = dampedPull(120);
    const hardPull = dampedPull(600);
    expect(shortPull).toBeGreaterThan(0);
    expect(mediumPull).toBeGreaterThan(shortPull);
    expect(mediumPull).toBeGreaterThanOrEqual(PULL_THRESHOLD_PX);
    expect(hardPull).toBeLessThanOrEqual(PULL_MAX_PX);
  });

  it('hanya mengaktifkan tarik-refresh di posisi scroll paling atas dengan 1 jari tanpa dialog', () => {
    expect(shouldStartPull({ scrollTop: 0, disabled: false, hasDialog: false, touches: 1 })).toBe(true);
    expect(shouldStartPull({ scrollTop: 1, disabled: false, hasDialog: false, touches: 1 })).toBe(true);
    expect(shouldStartPull({ scrollTop: 25, disabled: false, hasDialog: false, touches: 1 })).toBe(false);
    expect(shouldStartPull({ scrollTop: 0, disabled: true, hasDialog: false, touches: 1 })).toBe(false);
    expect(shouldStartPull({ scrollTop: 0, disabled: false, hasDialog: true, touches: 1 })).toBe(false);
    expect(shouldStartPull({ scrollTop: 0, disabled: false, hasDialog: false, touches: 2 })).toBe(false);
    expect(shouldStartPull({ scrollTop: 0, disabled: false, hasDialog: false, touches: 1, inInteractiveChild: true })).toBe(false);
  });
});
