import type { Queue } from '@/domain/broker';
import type { DashboardSettings, Topology } from '@/shared/contracts';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin, LiveQueueStats, MessageBus } from '../ports';
import type { LayoutService } from '../layout/layout-service';
import type { ConsumerService, InflightTracker } from '../simulation/consumer-service';
import type { ProducerService } from '../simulation/producer-service';

export interface GetTopologyDeps {
  admin: BrokerAdmin;
  guard: AccessGuard;
  settings: Omit<DashboardSettings, 'access'>;
  bus: MessageBus;
  producers: ProducerService;
  consumers: ConsumerService;
  inflight: InflightTracker;
  layout: LayoutService;
}

/**
 * Monta a visão completa do playground: topologia do broker + entidades simuladas.
 * Contagens da Management API são corrigidas com dados em tempo real (AMQP + consumers locais).
 */
export class GetTopology {
  constructor(private readonly deps: GetTopologyDeps) {}

  async execute(options: { includeSystem?: boolean } = {}): Promise<Topology> {
    const { admin, bus, guard } = this.deps;
    const listedAt = guard.now();
    const [exchanges, queues, bindings] = await Promise.all([
      admin.listExchanges({ includeSystem: options.includeSystem }),
      admin.listQueues(),
      admin.listBindings(),
    ]);
    guard.prune('queue', new Set(queues.map((q) => q.name)), listedAt);
    // Exchanges gerenciadas nunca são de sistema, então a lista sem amq.* basta.
    guard.prune('exchange', new Set(exchanges.map((e) => e.name)), listedAt);

    // Contagem em tempo real só das filas do app: em vhosts grandes, inspecionar tudo a cada poll pesaria no broker.
    const managedQueues = new Set(guard.managed('queue'));
    const live = await bus.inspectQueues(queues.filter((q) => !q.exclusive && managedQueues.has(q.name)).map((q) => q.name));
    const inflight = this.deps.inflight.inflightByQueue();
    const visibleExchanges = new Set(exchanges.map((e) => e.name));

    return {
      exchanges,
      queues: queues.map((q) => withLiveCounts(q, live[q.name], inflight[q.name])),
      bindings: bindings.filter((b) => b.source !== '' && visibleExchanges.has(b.source)),
      producers: this.deps.producers.list(),
      consumers: this.deps.consumers.list(),
      layout: this.deps.layout.get(),
      connected: bus.isConnected(),
      managed: { exchanges: guard.managed('exchange'), queues: [...managedQueues] },
      settings: { ...this.deps.settings, access: guard.settings },
    };
  }
}

function withLiveCounts(queue: Queue, live: LiveQueueStats | undefined, inflight: number | undefined): Queue {
  const ready = live?.ready ?? queue.ready;
  const unacked = inflight ?? queue.unacked;
  return { ...queue, ready, unacked, messages: ready + unacked, consumers: live?.consumers ?? queue.consumers };
}
