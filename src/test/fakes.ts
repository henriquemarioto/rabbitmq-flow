import { AccessGuard } from '@/application/access/access-guard';
import { DEFAULT_ACCESS, type AccessSettings, type ResourceKind } from '@/domain/access';
import type { Topology } from '@/shared/contracts';
import { InMemoryManagedRegistry } from './in-memory-repository';
import type { Cancel, EventLog, MessageBus, Scheduler } from '@/application/ports';
import type { AppEvent, NewEvent } from '@/domain/events/app-event';
import type { Randomness } from '@/domain/simulation';

/** Dublês de teste para os ports da aplicação. */

export const fixedRandom = (value: number): Randomness => ({ next: () => value, uuid: () => 'uuid-1' });

export class ManualScheduler implements Scheduler {
  private tasks: Array<{ task: () => void; interval: boolean; cancelled: boolean }> = [];

  every(_ms: number, task: () => void): Cancel {
    return this.add(task, true);
  }

  after(_ms: number, task: () => void): Cancel {
    return this.add(task, false);
  }

  /** Executa uma rodada de todas as tarefas pendentes. */
  tick(): void {
    const current = this.tasks.filter((t) => !t.cancelled);
    this.tasks = current.filter((t) => t.interval);
    current.forEach((t) => t.task());
  }

  get pending(): number {
    return this.tasks.filter((t) => !t.cancelled).length;
  }

  private add(task: () => void, interval: boolean): Cancel {
    const entry = { task, interval, cancelled: false };
    this.tasks.push(entry);
    return () => {
      entry.cancelled = true;
    };
  }
}

export class MemoryEventLog implements EventLog {
  readonly events: AppEvent[] = [];
  record(event: NewEvent): AppEvent {
    const stored = { ...event, id: this.events.length + 1, ts: 0 };
    this.events.push(stored);
    return stored;
  }
  after(id: number) {
    return this.events.filter((e) => e.id > id);
  }
  lastId() {
    return this.events.length;
  }
  clear() {
    this.events.length = 0;
  }
}

export const sequentialIds = () => {
  let n = 0;
  return { next: () => `id-${++n}` };
};

export function fakeBus(overrides: Partial<MessageBus> = {}): MessageBus & { published: Array<{ exchange: string; routingKey: string; payload: string; source: string }> } {
  const published: Array<{ exchange: string; routingKey: string; payload: string; source: string }> = [];
  return {
    published,
    isConnected: () => true,
    connect: async () => undefined,
    publish: async (message, source) => {
      published.push({ exchange: message.exchange, routingKey: message.routingKey, payload: message.payload, source });
    },
    consume: async () => ({ isOpen: true, close: async () => undefined }),
    inspectQueues: async () => ({}),
    moveMessages: async () => ({ moved: 0, skipped: 0, returned: 0 }),
    close: async () => undefined,
    ...overrides,
  };
}

/** Guard de teste. Por padrão permite tudo (`allowUnmanagedWrites`), para testes que não tratam de proteção. */
export function testGuard(
  settings: Partial<AccessSettings> = { allowUnmanagedWrites: true },
  existing: Partial<Record<ResourceKind, string[]>> = {},
) {
  const registry = new InMemoryManagedRegistry();
  let now = 1;
  const guard = new AccessGuard(
    { ...DEFAULT_ACCESS, ...settings },
    registry,
    { exists: async (kind, name) => existing[kind]?.includes(name) ?? false },
    { now: () => new Date(now++) },
  );
  return Object.assign(guard, { registry });
}

/** Campos de `Topology` que os testes de UI não exercitam. */
export const topologyDefaults = {
  managed: { exchanges: [], queues: [] },
  hidden: { exchanges: 0, queues: 0 },
  session: { user: 'anonymous', role: 'admin' },
  clients: [],
  settings: { access: DEFAULT_ACCESS, vhost: '/', managementUiUrl: null, maxResources: 300 },
} satisfies Partial<Topology>;
