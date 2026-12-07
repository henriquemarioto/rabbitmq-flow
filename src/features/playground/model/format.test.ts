import { describe, expect, it } from 'vitest';
import { formatDuration } from './format';

describe('formatDuration', () => {
  it.each([
    [0, '0 s'],
    [45, '45 s'],
    [60, '1 min'],
    [719, '12 min'],
    [3600, '1 h'],
    [12_000, '3 h 20 min'],
    [86_400 * 2 + 3600 * 4, '2 d 4 h'],
  ])('%i s → %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});
