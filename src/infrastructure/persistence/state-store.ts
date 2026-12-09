import type { EntityRepository, LayoutRepository, ManagedResourceRegistry } from '@/application/ports';
import type { ResourceKind } from '@/domain/access';
import type { Layout } from '@/domain/layout';
import type { Consumer, Producer } from '@/domain/simulation';
import type { JsonStateFile, StateSnapshot } from './json-state-file';

/**
 * Estado em memória (fonte da verdade em tempo de execução) persistido em JSON.
 * Expõe um repositório por agregado.
 */
export class StateStore {
  readonly producers: EntityRepository<Producer>;
  readonly consumers: EntityRepository<Consumer>;
  readonly layout: LayoutRepository;
  readonly managed: ManagedResourceRegistry;

  private readonly state: StateSnapshot;

  constructor(
    private readonly file: JsonStateFile,
    vhost?: string,
  ) {
    this.state = file.load();
    if (vhost !== undefined) this.state.vhost = vhost;
    const persist = () => this.file.scheduleSave(() => this.state);
    this.producers = new SnapshotEntityRepository(() => this.state.producers, (items) => (this.state.producers = items), persist);
    this.consumers = new SnapshotEntityRepository(() => this.state.consumers, (items) => (this.state.consumers = items), persist);
    this.layout = new SnapshotLayoutRepository(() => this.state.layout, (layout) => (this.state.layout = layout), persist);
    this.managed = new SnapshotManagedRegistry(() => this.state.managed, persist);
  }

  /** Grava imediatamente as alterações pendentes (desligamento do processo). */
  flush(): void {
    this.file.flush();
  }

  /** Grava o pendente e ignora alterações posteriores (sessão descartada). */
  close(): void {
    this.file.close();
  }
}

class SnapshotEntityRepository<T extends { id: string }> implements EntityRepository<T> {
  constructor(
    private readonly read: () => T[],
    private readonly write: (items: T[]) => void,
    private readonly persist: () => void,
  ) {}

  list(): T[] {
    return [...this.read()];
  }

  find(id: string): T | undefined {
    return this.read().find((item) => item.id === id);
  }

  save(entity: T): void {
    const items = this.read();
    const index = items.findIndex((item) => item.id === entity.id);
    this.write(index === -1 ? [...items, entity] : items.map((item, i) => (i === index ? entity : item)));
    this.persist();
  }

  delete(id: string): void {
    this.write(this.read().filter((item) => item.id !== id));
    this.persist();
  }

  clear(): void {
    this.write([]);
    this.persist();
  }
}

class SnapshotLayoutRepository implements LayoutRepository {
  constructor(
    private readonly read: () => Layout,
    private readonly write: (layout: Layout) => void,
    private readonly persist: () => void,
  ) {}

  get(): Layout {
    return { ...this.read() };
  }

  merge(positions: Layout): void {
    this.write({ ...this.read(), ...positions });
    this.persist();
  }

  clear(): void {
    this.write({});
    this.persist();
  }
}

class SnapshotManagedRegistry implements ManagedResourceRegistry {
  constructor(
    private readonly read: () => Record<ResourceKind, Record<string, number>>,
    private readonly persist: () => void,
  ) {}

  isManaged(kind: ResourceKind, name: string): boolean {
    return Object.hasOwn(this.read()[kind], name);
  }

  list(kind: ResourceKind): string[] {
    return Object.keys(this.read()[kind]);
  }

  add(kind: ResourceKind, name: string, at: number): void {
    this.read()[kind][name] = at;
    this.persist();
  }

  remove(kind: ResourceKind, name: string): void {
    if (!this.isManaged(kind, name)) return;
    delete this.read()[kind][name];
    this.persist();
  }

  prune(kind: ResourceKind, existing: ReadonlySet<string>, before: number): void {
    const entries = this.read()[kind];
    const stale = Object.entries(entries).filter(([name, at]) => at < before && !existing.has(name));
    if (stale.length === 0) return;
    stale.forEach(([name]) => delete entries[name]);
    this.persist();
  }
}
