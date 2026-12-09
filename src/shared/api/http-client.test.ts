import { describe, expect, it } from 'vitest';
import { filenameOf } from './http-client';

describe('filenameOf', () => {
  it('lê o nome sugerido em Content-Disposition', () => {
    expect(filenameOf('attachment; filename="definitions-orders-2026-12-08.json"')).toBe('definitions-orders-2026-12-08.json');
    expect(filenameOf('attachment')).toBeNull();
    expect(filenameOf(null)).toBeNull();
  });
});
