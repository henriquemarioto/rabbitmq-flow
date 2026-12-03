import type { ResourceKind } from '@/domain/access';
import type { Layout } from '@/domain/layout';
import type { Consumer, Producer } from '@/domain/simulation';

export interface EntityRepository<T extends { id: string }> {
  list(): T[];
  find(id: string): T | undefined;
  save(entity: T): void;
  delete(id: string): void;
  clear(): void;
}

export type ProducerRepository = EntityRepository<Producer>;
export type ConsumerRepository = EntityRepository<Consumer>;

export interface LayoutRepository {
  get(): Layout;
  merge(positions: Layout): void;
  clear(): void;
}

/**
 * Recursos do broker criados por este app (os únicos que o reset apaga
 * e, por padrão, os únicos que podem ser alterados).
 */
export interface ManagedResourceRegistry {
  isManaged(kind: ResourceKind, name: string): boolean;
  list(kind: ResourceKind): string[];
  add(kind: ResourceKind, name: string, at: number): void;
  remove(kind: ResourceKind, name: string): void;
  /** Esquece recursos que sumiram do broker (registrados antes de `before`, para não perder criações em andamento). */
  prune(kind: ResourceKind, existing: ReadonlySet<string>, before: number): void;
}
