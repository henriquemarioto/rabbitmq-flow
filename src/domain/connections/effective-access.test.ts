import { describe, expect, it } from 'vitest';
import { defaultSettings, type ConnectionSettings } from './connection';
import { effectiveAccess, type GlobalAccess } from './effective-access';

const global = (overrides: Partial<GlobalAccess> = {}): GlobalAccess => ({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [], ...overrides });
const settings = (overrides: Partial<ConnectionSettings> = {}): ConnectionSettings => ({
  readOnly: false,
  allowUnmanagedWrites: false,
  protectedPatterns: [],
  ...overrides,
});

describe('effectiveAccess', () => {
  it('READ_ONLY do servidor sempre vence', () => {
    expect(effectiveAccess(global({ readOnly: true }), settings({ readOnly: false }))).toMatchObject({ readOnly: true, readOnlySource: 'global' });
    expect(effectiveAccess(global({ readOnly: true }), settings({ readOnly: true }))).toMatchObject({ readOnly: true, readOnlySource: 'global' });
  });

  it('modo leitura da conexão aparece com a origem "connection"', () => {
    expect(effectiveAccess(global(), settings({ readOnly: true }))).toMatchObject({ readOnly: true, readOnlySource: 'connection' });
    expect(effectiveAccess(global(), settings())).toMatchObject({ readOnly: false, readOnlySource: null });
  });

  it('padrões protegidos são a união sem repetição', () => {
    const access = effectiveAccess(global({ protectedPatterns: ['audit', 'payments.*'] }), settings({ protectedPatterns: ['payments.*', 'orders'] }));
    expect(access.protectedPatterns).toEqual(['audit', 'payments.*', 'orders']);
  });

  it('liberar recursos externos é decisão da conexão', () => {
    expect(effectiveAccess(global({ allowUnmanagedWrites: true }), settings()).allowUnmanagedWrites).toBe(false);
    expect(effectiveAccess(global(), settings({ allowUnmanagedWrites: true })).allowUnmanagedWrites).toBe(true);
  });
});

describe('defaultSettings', () => {
  it('produção começa em modo leitura; os demais herdam o servidor', () => {
    const env = settings({ allowUnmanagedWrites: true, protectedPatterns: ['a'] });
    expect(defaultSettings('prod', env)).toEqual({ readOnly: true, allowUnmanagedWrites: true, protectedPatterns: ['a'] });
    expect(defaultSettings('dev', env).readOnly).toBe(false);
    expect(defaultSettings('staging', settings({ readOnly: true })).readOnly).toBe(true);
  });
});
