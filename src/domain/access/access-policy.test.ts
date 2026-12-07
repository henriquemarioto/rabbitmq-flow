import { describe, expect, it } from 'vitest';
import { format, type Message } from '@/i18n';
import { DEFAULT_ACCESS, deleteDenial, isProtectedName, modifyDenial, parsePatternList, readOnlyDenial, type AccessSettings } from './access-policy';

const text = (m: Message | null) => (m ? format('en', m) : null);
const settings = (overrides: Partial<AccessSettings> = {}): AccessSettings => ({ ...DEFAULT_ACCESS, ...overrides });

describe('access policy', () => {
  it('permite alterar recursos gerenciados', () => {
    expect(text(modifyDenial(settings(), { kind: 'queue', name: 'orders', managed: true }))).toBeNull();
  });

  it('bloqueia recursos externos por padrão', () => {
    expect(text(modifyDenial(settings(), { kind: 'queue', name: 'orders', managed: false }))).toMatch(/ALLOW_UNMANAGED_WRITES/);
    expect(text(modifyDenial(settings({ allowUnmanagedWrites: true }), { kind: 'queue', name: 'orders', managed: false }))).toBeNull();
  });

  it('modo somente leitura bloqueia tudo', () => {
    expect(text(modifyDenial(settings({ readOnly: true }), { kind: 'queue', name: 'demo', managed: true }))).toMatch(/read-only/);
  });

  it('mensagem do modo leitura indica a origem', () => {
    const ref = { kind: 'queue', name: 'demo', managed: true } as const;
    expect(text(modifyDenial(settings({ readOnly: true, readOnlySource: 'global' }), ref))).toMatch(/READ_ONLY=true/);
    expect(text(modifyDenial(settings({ readOnly: true, readOnlySource: 'connection' }), ref))).toMatch(/connection is read-only/);
    expect(text(readOnlyDenial(settings({ readOnly: false, readOnlySource: null })))).toBeNull();
  });

  it('padrões protegidos vencem até ALLOW_UNMANAGED_WRITES', () => {
    const s = settings({ allowUnmanagedWrites: true, protectedPatterns: ['payments.*', 'audit'] });
    expect(text(modifyDenial(s, { kind: 'queue', name: 'payments.in', managed: true }))).toMatch(/PROTECTED_RESOURCES/);
    expect(text(modifyDenial(s, { kind: 'exchange', name: 'audit', managed: false }))).toMatch(/PROTECTED_RESOURCES/);
    expect(text(modifyDenial(s, { kind: 'queue', name: 'auditx', managed: false }))).toBeNull();
  });

  it('glob trata caracteres de regex literalmente', () => {
    expect(isProtectedName(settings({ protectedPatterns: ['a.b'] }), 'axb')).toBe(false);
    expect(isProtectedName(settings({ protectedPatterns: ['q?'] }), 'q1')).toBe(true);
  });

  it('exchanges do sistema nunca são apagadas', () => {
    const s = settings({ allowUnmanagedWrites: true });
    expect(text(deleteDenial(s, { kind: 'exchange', name: 'amq.topic', managed: false }))).toMatch(/system/);
    expect(text(modifyDenial(s, { kind: 'exchange', name: 'amq.topic', managed: false }))).toBeNull();
    expect(text(modifyDenial(settings(), { kind: 'exchange', name: '', managed: false }))).toMatch(/system/);
  });

  it('parsePatternList', () => {
    expect(parsePatternList(' a, b.*\nc ,,')).toEqual(['a', 'b.*', 'c']);
    expect(parsePatternList(undefined)).toEqual([]);
  });
});
