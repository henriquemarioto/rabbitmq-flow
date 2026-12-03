import { DEFAULT_ACCESS, deleteDenial, modifyDenial, readOnlyDenial, type AccessSettings, type ResourceKind } from '@/domain/access';
import type { Topology } from '@/shared/contracts';

/**
 * Visão das regras de proteção no cliente: as mesmas funções que o servidor impõe,
 * usadas para desabilitar ações e explicar o motivo antes de o usuário tentar.
 */
export interface AccessView {
  settings: AccessSettings;
  readOnly: string | null;
  isManaged(kind: ResourceKind, name: string): boolean;
  /** Motivo pelo qual o recurso não pode ser alterado, ou `null`. */
  modify(kind: ResourceKind, name: string): string | null;
  /** Motivo pelo qual o recurso não pode ser apagado/esvaziado, ou `null`. */
  destroy(kind: ResourceKind, name: string): string | null;
}

export function buildAccess(topology: Topology | null): AccessView {
  const settings = topology?.settings.access ?? DEFAULT_ACCESS;
  const managed = {
    exchange: new Set(topology?.managed.exchanges ?? []),
    queue: new Set(topology?.managed.queues ?? []),
  };
  const isManaged = (kind: ResourceKind, name: string) => managed[kind].has(name);
  return {
    settings,
    readOnly: readOnlyDenial(settings),
    isManaged,
    modify: (kind, name) => modifyDenial(settings, { kind, name, managed: isManaged(kind, name) }),
    destroy: (kind, name) => deleteDenial(settings, { kind, name, managed: isManaged(kind, name) }),
  };
}
