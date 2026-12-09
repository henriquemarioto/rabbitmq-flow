import { buildClientApps, EMPTY_ACTIVITY, selectView, type ClientApp, type Queue } from '@/domain/broker';
import type { DashboardSettings, Topology } from '@/shared/contracts';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin, LiveQueueStats, MessageBus } from '../ports';
import type { LayoutService } from '../layout/layout-service';
import type { ConsumerService, InflightTracker } from '../simulation/consumer-service';
import type { ProducerService } from '../simulation/producer-service';
import type { QueueHistory } from './queue-history';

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
  /** Nome da conexão AMQP deste app (excluída da lista de aplicações). */
  connectionName: string;
  /** Histórico das filas: amostrado a cada leitura da topologia (só as filas exibidas). */
  history?: QueueHistory;
}

/** Limite de aplicações no canvas (as que consomem mais filas primeiro). */
export const MAX_CLIENT_APPS = 100;

export interface TopologyQuery {
  includeSystem?: boolean;
  /** Termos de busca (glob ou trecho do nome). */
  search?: readonly string[];
  /** Só recursos criados por este app. */
  managedOnly?: boolean;
  /** Incluir aplicações reais conectadas (consumers/publishers). */
  includeClients?: boolean;
  /** Ignorar o limite do canvas (exportação: nada pode ficar de fora em silêncio). */
  unlimited?: boolean;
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
    const includeClients = (options.includeClients ?? true) && !options.managedOnly;
    const [exchanges, queues, bindings, activity] = await Promise.all([
      admin.listExchanges({ includeSystem: options.includeSystem }),
      admin.listQueues(),
      admin.listBindings(),
      includeClients ? admin.listClientActivity() : Promise.resolve(EMPTY_ACTIVITY),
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
        limit: options.unlimited ? Number.MAX_SAFE_INTEGER : this.deps.view.maxResources,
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
    const clients = visibleClients(buildClientApps(activity, this.deps.connectionName), shownQueues, filtered);
    const shown = view.queues.map((q) => withLiveCounts(q, live[q.name], inflight[q.name]));
    // A exportação (sem limite) não amostra: só o polling do canvas alimenta o histórico.
    if (!options.unlimited) this.deps.history?.record(shown);

    return {
      exchanges: view.exchanges,
      queues: shown,
      bindings: view.bindings,
      producers,
      consumers,
      clients,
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

/**
 * Com recorte ativo, só aparecem aplicações que consomem de filas visíveis (e só esse consumo).
 * Sem recorte, aparecem todas, inclusive as que só publicam.
 */
function visibleClients(apps: ClientApp[], shownQueues: ReadonlySet<string>, filtered: boolean): ClientApp[] {
  const result = apps
    .map((app) => ({ ...app, consumes: app.consumes.filter((use) => shownQueues.has(use.queue)) }))
    .filter((app) => !filtered || app.consumes.length > 0);
  return result.sort((a, b) => b.consumes.length - a.consumes.length || a.name.localeCompare(b.name)).slice(0, MAX_CLIENT_APPS);
}

