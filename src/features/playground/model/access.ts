import { DEFAULT_ACCESS, deleteDenial, modifyDenial, readOnlyDenial, type AccessSettings, type ResourceKind } from '@/domain/access';
import { msg, type Message } from '@/i18n';
import type { Topology } from '@/shared/contracts';

/**
 * Visão das regras de proteção no cliente: as mesmas funções que o servidor impõe,
 * usadas para desabilitar ações e explicar o motivo antes de o usuário tentar.
 */
export interface AccessView {
  settings: AccessSettings;
  /** Motivo pelo qual nada pode ser alterado (READ_ONLY ou perfil leitor), ou `null`. */
  readOnly: string | null;
  isManaged(kind: ResourceKind, name: string): boolean;
  /** Motivo pelo qual o recurso não pode ser alterado, ou `null`. */
  modify(kind: ResourceKind, name: string): string | null;
  /** Motivo pelo qual o recurso não pode ser apagado/esvaziado, ou `null`. */
  destroy(kind: ResourceKind, name: string): string | null;
}

/** `format` traduz as negativas no idioma atual (a visão já entrega texto pronto para tooltips e toasts). */
export function buildAccess(topology: Topology | null, format: (message: Message) => string = (m) => m.key): AccessView {
  const settings = topology?.settings.access ?? DEFAULT_ACCESS;
  const managed = {
    exchange: new Set(topology?.managed.exchanges ?? []),
    queue: new Set(topology?.managed.queues ?? []),
  };
  const isManaged = (kind: ResourceKind, name: string) => managed[kind].has(name);
  const text = (message: Message | null) => (message ? format(message) : null);
  // O servidor recusa qualquer escrita do leitor; o cliente espelha isso desabilitando tudo.
  const viewer = topology?.session.role === 'viewer' ? msg('access.viewer') : null;
  return {
    settings,
    readOnly: text(readOnlyDenial(settings) ?? viewer),
    isManaged,
    modify: (kind, name) => text(readOnlyDenial(settings) ?? viewer ?? modifyDenial(settings, { kind, name, managed: isManaged(kind, name) })),
    destroy: (kind, name) => text(readOnlyDenial(settings) ?? viewer ?? deleteDenial(settings, { kind, name, managed: isManaged(kind, name) })),
  };
}
