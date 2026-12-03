import type { EntityRepository, ManagedResourceRegistry } from '@/application/ports';
import type { ResourceKind } from '@/domain/access';

export class InMemoryRepository<T extends { id: string }> implements EntityRepository<T> {
  private items = new Map<string, T>();
  list() {
    return [...this.items.values()];
  }
  find(id: string) {
    return this.items.get(id);
  }
  save(entity: T) {
    this.items.set(entity.id, entity);
  }
  delete(id: string) {
    this.items.delete(id);
  }
  clear() {
    this.items.clear();
  }
}

export class InMemoryManagedRegistry implements ManagedResourceRegistry {
  readonly entries: Record<ResourceKind, Map<string, number>> = { exchange: new Map(), queue: new Map() };
  isManaged(kind: ResourceKind, name: string) {
    return this.entries[kind].has(name);
  }
  list(kind: ResourceKind) {
    return [...this.entries[kind].keys()];
  }
  add(kind: ResourceKind, name: string, at: number) {
    this.entries[kind].set(name, at);
  }
  remove(kind: ResourceKind, name: string) {
    this.entries[kind].delete(name);
  }
  prune(kind: ResourceKind, existing: ReadonlySet<string>, before: number) {
    for (const [name, at] of this.entries[kind]) if (at < before && !existing.has(name)) this.entries[kind].delete(name);
  }
}
