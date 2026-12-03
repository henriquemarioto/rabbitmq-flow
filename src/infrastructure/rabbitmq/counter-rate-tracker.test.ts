import { describe, expect, it } from 'vitest';
import { CounterRateTracker } from './counter-rate-tracker';

describe('CounterRateTracker', () => {
  it('calcula a taxa a partir de contadores acumulados', () => {
    let now = 0;
    const tracker = new CounterRateTracker(10_000, () => now);
    expect(tracker.rate('k', 0)).toBe(0);
    now = 2000;
    expect(tracker.rate('k', 10)).toBe(5);
  });

  it('recomeça quando o contador volta a zero', () => {
    let now = 0;
    const tracker = new CounterRateTracker(10_000, () => now);
    tracker.rate('k', 100);
    now = 1000;
    expect(tracker.rate('k', 0)).toBe(0);
  });
});
