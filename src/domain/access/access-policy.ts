import { msg, type Message } from '@/i18n';
import { DEFAULT_EXCHANGE_NAME, isSystemExchange } from '../broker/exchange';
import { matchesAnyGlob, parsePatternList } from '../shared/patterns';

/**
 * Regras de proteção do broker. Funções puras, usadas pelo servidor (que as impõe)
 * e pelo cliente (que desabilita ações que seriam recusadas).
 *
 * - Recursos "gerenciados" são os criados por este app; os demais são "externos".
 * - Por padrão, recursos externos são só leitura: não podem ser apagados, esvaziados,
 *   consumidos, receber mensagens nem ter bindings/DLX alterados.
 * - `protectedPatterns` nunca podem ser alterados, nem com `allowUnmanagedWrites`.
 * - `readOnly` bloqueia qualquer alteração.
 */
export interface AccessSettings {
  readOnly: boolean;
  /**
   * Quem ligou o modo leitura: o servidor (READ_ONLY) ou a conexão ativa.
   * Ausente equivale a `'global'` (único caso antes das conexões salvas).
   */
  readOnlySource?: ReadOnlySource;
  allowUnmanagedWrites: boolean;
  protectedPatterns: readonly string[];
}

export type ReadOnlySource = 'global' | 'connection' | null;

export const RESOURCE_KINDS = ['exchange', 'queue'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export interface ResourceRef {
  kind: ResourceKind;
  name: string;
  /** Criado por este app. */
  managed: boolean;
}

export const DEFAULT_ACCESS: AccessSettings = { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] };

export function isProtectedName(settings: AccessSettings, name: string): boolean {
  return matchesAnyGlob(settings.protectedPatterns, name);
}

/** Lista de padrões (reexportada para quem já importa daqui). */
export { parsePatternList };

/** Motivo pelo qual o app está todo em modo leitura, ou `null`. */
export function readOnlyDenial(settings: AccessSettings): Message | null {
  if (!settings.readOnly) return null;
  return settings.readOnlySource === 'connection' ? msg('access.readOnlyConnection') : msg('access.readOnly');
}

/** Motivo pelo qual o recurso não pode ser alterado, ou `null` se pode. */
export function modifyDenial(settings: AccessSettings, ref: ResourceRef): Message | null {
  const readOnly = readOnlyDenial(settings);
  if (readOnly) return readOnly;
  const name = ref.name || '(default)';
  if (ref.kind === 'exchange' && (ref.name === DEFAULT_EXCHANGE_NAME || isSystemExchange(ref.name)) && !settings.allowUnmanagedWrites) {
    return msg('access.systemExchangeModify', { name });
  }
  if (isProtectedName(settings, ref.name)) {
    return msg(ref.kind === 'queue' ? 'access.protectedQueue' : 'access.protectedExchange', { name });
  }
  if (!ref.managed && !settings.allowUnmanagedWrites) {
    return msg(ref.kind === 'queue' ? 'access.unmanagedQueue' : 'access.unmanagedExchange', { name });
  }
  return null;
}

/** Exchanges do sistema (default e amq.*) nunca podem ser apagadas. */
export function deleteDenial(settings: AccessSettings, ref: ResourceRef): Message | null {
  if (ref.kind === 'exchange' && isSystemExchange(ref.name)) return msg('access.systemExchangeDelete', { name: ref.name || '(default)' });
  return modifyDenial(settings, ref);
}

/** Uma confirmação explícita é válida quando repete exatamente o nome do recurso. */
export const isConfirmed = (name: string, confirm: string | null | undefined): boolean => confirm === name;
