import { selectView, type Queue } from '@/domain/broker';
import type { DashboardSettings, Topology } from '@/shared/contracts';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin, LiveQueueStats, MessageBus } from '../ports';
import type { LayoutService } from '../layout/layout-service';
import type { ConsumerService, InflightTracker } from '../simulation/consumer-service';
import type { ProducerService } from '../simulation/producer-service';

export interface GetTopologyDeps {
  admin: BrokerAdmin;
  guard: AccessGuard;
  settings: Omit<DashboardSettings, 'access' | 'maxResources'>;
  bus: MessageBus;
  producers: ProducerService;
  consumers: ConsumerService;
  inflight: InflightTracker;
  layout: LayoutService;
  /** Recorte do servidor: padrões visíveis e limite de recursos no canvas. */
  view: { visible: readonly string[]; maxResources: number };
}

export interface TopologyQuery {
  includeSystem?: boolean;
  /** Termos de busca (glob ou trecho do nome). */
  search?: readonly string[];
  /** Só recursos criados por este app. */
  managedOnly?: boolean;
}

/**
 * Monta a visão completa do playground: topologia do broker + entidades simuladas.
 * Contagens da Management API são corrigidas com dados em tempo real (AMQP + consumers locais).
 */
export class GetTopology {
  constructor(private readonly deps: GetTopologyDeps) {}

  async execute(options: TopologyQuery = {}): Promise<Omit<Topology, 'session'>> {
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

    const managedQueues = new Set(guard.managed('queue'));
    const managedExchanges = new Set(guard.managed('exchange'));
    const search = options.search ?? [];
    const managedOnly = options.managedOnly ?? false;
    const view = selectView(
      { exchanges, queues, bindings: bindings.filter((b) => b.source !== '') },
      {
        visible: this.deps.view.visible,
        search,
        managedOnly,
        managed: { exchanges: managedExchanges, queues: managedQueues },
        limit: this.deps.view.maxResources,
      },
    );

    // Contagem em tempo real só das filas do app: em vhosts grandes, inspecionar tudo a cada poll pesaria no broker.
    const live = await bus.inspectQueues(view.queues.filter((q) => !q.exclusive && managedQueues.has(q.name)).map((q) => q.name));
    const inflight = this.deps.inflight.inflightByQueue();

    // Com recorte ativo, simulações ligadas a recursos fora da vista também somem (ficariam soltas no canvas).
    const filtered = search.length > 0 || managedOnly || this.deps.view.visible.length > 0 || view.hidden.queues + view.hidden.exchanges > 0;
    const shownQueues = new Set(view.queues.map((q) => q.name));
    const shownExchanges = new Set(view.exchanges.map((e) => e.name));
    const producers = this.deps.producers
      .list()
      .filter((p) => !filtered || !p.target || (p.target.type === 'queue' ? shownQueues : shownExchanges).has(p.target.name));
    const consumers = this.deps.consumers.list().filter((c) => !filtered || !c.queue || shownQueues.has(c.queue));

    return {
      exchanges: view.exchanges,
      queues: view.queues.map((q) => withLiveCounts(q, live[q.name], inflight[q.name])),
      bindings: view.bindings,
      producers,
      consumers,
      layout: this.deps.layout.get(),
      connected: bus.isConnected(),
      managed: { exchanges: [...managedExchanges], queues: [...managedQueues] },
      hidden: view.hidden,
      settings: { ...this.deps.settings, access: guard.settings, maxResources: this.deps.view.maxResources },
    };
  }
}

function withLiveCounts(queue: Queue, live: LiveQueueStats | undefined, inflight: number | undefined): Queue {
  const ready = live?.ready ?? queue.ready;
  const unacked = inflight ?? queue.unacked;
  return { ...queue, ready, unacked, messages: ready + unacked, consumers: live?.consumers ?? queue.consumers };
}
