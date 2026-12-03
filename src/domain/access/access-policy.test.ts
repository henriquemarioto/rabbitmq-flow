import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCESS, deleteDenial, isProtectedName, modifyDenial, parsePatternList, type AccessSettings } from './access-policy';

const settings = (overrides: Partial<AccessSettings> = {}): AccessSettings => ({ ...DEFAULT_ACCESS, ...overrides });

describe('access policy', () => {
  it('permite alterar recursos gerenciados', () => {
    expect(modifyDenial(settings(), { kind: 'queue', name: 'orders', managed: true })).toBeNull();
  });

  it('bloqueia recursos externos por padrão', () => {
    expect(modifyDenial(settings(), { kind: 'queue', name: 'orders', managed: false })).toMatch(/ALLOW_UNMANAGED_WRITES/);
    expect(modifyDenial(settings({ allowUnmanagedWrites: true }), { kind: 'queue', name: 'orders', managed: false })).toBeNull();
  });

  it('modo somente leitura bloqueia tudo', () => {
    expect(modifyDenial(settings({ readOnly: true }), { kind: 'queue', name: 'demo', managed: true })).toMatch(/somente leitura/);
  });

  it('padrões protegidos vencem até ALLOW_UNMANAGED_WRITES', () => {
    const s = settings({ allowUnmanagedWrites: true, protectedPatterns: ['payments.*', 'audit'] });
    expect(modifyDenial(s, { kind: 'queue', name: 'payments.in', managed: true })).toMatch(/PROTECTED_RESOURCES/);
    expect(modifyDenial(s, { kind: 'exchange', name: 'audit', managed: false })).toMatch(/PROTECTED_RESOURCES/);
    expect(modifyDenial(s, { kind: 'queue', name: 'auditx', managed: false })).toBeNull();
  });

  it('glob trata caracteres de regex literalmente', () => {
    expect(isProtectedName(settings({ protectedPatterns: ['a.b'] }), 'axb')).toBe(false);
    expect(isProtectedName(settings({ protectedPatterns: ['q?'] }), 'q1')).toBe(true);
  });

  it('exchanges do sistema nunca são apagadas', () => {
    const s = settings({ allowUnmanagedWrites: true });
    expect(deleteDenial(s, { kind: 'exchange', name: 'amq.topic', managed: false })).toMatch(/sistema/);
    expect(modifyDenial(s, { kind: 'exchange', name: 'amq.topic', managed: false })).toBeNull();
    expect(modifyDenial(settings(), { kind: 'exchange', name: '', managed: false })).toMatch(/sistema/);
  });

  it('parsePatternList', () => {
    expect(parsePatternList(' a, b.*\nc ,,')).toEqual(['a', 'b.*', 'c']);
    expect(parsePatternList(undefined)).toEqual([]);
  });
});
