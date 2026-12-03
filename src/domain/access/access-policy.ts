import { DEFAULT_EXCHANGE_NAME, isSystemExchange } from '../broker/exchange';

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
  allowUnmanagedWrites: boolean;
  protectedPatterns: readonly string[];
}

export const RESOURCE_KINDS = ['exchange', 'queue'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export interface ResourceRef {
  kind: ResourceKind;
  name: string;
  /** Criado por este app. */
  managed: boolean;
}

export const DEFAULT_ACCESS: AccessSettings = { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] };

const LABEL: Record<ResourceKind, string> = { exchange: 'A exchange', queue: 'A fila' };

/** Converte um glob (`*` e `?`) em RegExp ancorada. */
function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`);
}

export function isProtectedName(settings: AccessSettings, name: string): boolean {
  return settings.protectedPatterns.some((pattern) => globToRegExp(pattern).test(name));
}

/** Lista separada por vírgula/quebra de linha → padrões não vazios. */
export function parsePatternList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(/[,\n]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Motivo pelo qual o app está todo em modo leitura, ou `null`. */
export function readOnlyDenial(settings: AccessSettings): string | null {
  return settings.readOnly ? 'O dashboard está em modo somente leitura (READ_ONLY=true).' : null;
}

/** Motivo pelo qual o recurso não pode ser alterado, ou `null` se pode. */
export function modifyDenial(settings: AccessSettings, ref: ResourceRef): string | null {
  const readOnly = readOnlyDenial(settings);
  if (readOnly) return readOnly;
  const display = ref.name || '(default)';
  if (ref.kind === 'exchange' && (ref.name === DEFAULT_EXCHANGE_NAME || isSystemExchange(ref.name)) && !settings.allowUnmanagedWrites) {
    return `A exchange "${display}" é do sistema e não pode ser alterada por este app (ALLOW_UNMANAGED_WRITES=false).`;
  }
  if (isProtectedName(settings, ref.name)) {
    return `${LABEL[ref.kind]} "${display}" está protegida por PROTECTED_RESOURCES.`;
  }
  if (!ref.managed && !settings.allowUnmanagedWrites) {
    return `${LABEL[ref.kind]} "${display}" não foi criada por este app. Para alterá-la, habilite ALLOW_UNMANAGED_WRITES.`;
  }
  return null;
}

/** Exchanges do sistema (default e amq.*) nunca podem ser apagadas. */
export function deleteDenial(settings: AccessSettings, ref: ResourceRef): string | null {
  if (ref.kind === 'exchange' && isSystemExchange(ref.name)) return `A exchange "${ref.name || '(default)'}" é do sistema e não pode ser apagada.`;
  return modifyDenial(settings, ref);
}

/** Uma confirmação explícita é válida quando repete exatamente o nome do recurso. */
export const isConfirmed = (name: string, confirm: string | null | undefined): boolean => confirm === name;
