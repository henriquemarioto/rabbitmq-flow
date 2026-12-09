import type { AccessSettings } from '../access/access-policy';
import type { ConnectionSettings } from './connection';

/** Proteções globais do servidor (READ_ONLY, ALLOW_UNMANAGED_WRITES, PROTECTED_RESOURCES). */
export interface GlobalAccess {
  readOnly: boolean;
  allowUnmanagedWrites: boolean;
  protectedPatterns: readonly string[];
}

/**
 * Proteções efetivas da conexão ativa. O `.env` só pode endurecer:
 * READ_ONLY=true vale para todas as conexões e PROTECTED_RESOURCES se soma à lista da conexão.
 * Já liberar recursos externos é decisão de cada conexão.
 */
export function effectiveAccess(global: GlobalAccess, settings: ConnectionSettings): AccessSettings {
  const readOnly = global.readOnly || settings.readOnly;
  return {
    readOnly,
    readOnlySource: global.readOnly ? 'global' : settings.readOnly ? 'connection' : null,
    allowUnmanagedWrites: settings.allowUnmanagedWrites,
    protectedPatterns: [...new Set([...global.protectedPatterns, ...settings.protectedPatterns])],
  };
}
