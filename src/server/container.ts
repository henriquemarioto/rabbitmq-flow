import 'server-only';
import path from 'node:path';
import { AccessGuard } from '@/application/access/access-guard';
import { BindingService } from '@/application/broker/binding-service';
import { BrokerReset } from '@/application/broker/broker-reset';
import { ExchangeService } from '@/application/broker/exchange-service';
import { MessageMover } from '@/application/broker/message-mover';
import { QueueService } from '@/application/broker/queue-service';
import { LayoutService } from '@/application/layout/layout-service';
import { ApplicationLifecycle } from '@/application/lifecycle';
import type { AuditLog, BrokerAdmin, EventLog, MessageBus } from '@/application/ports';
import { SCENARIOS } from '@/application/scenarios/catalog';
import { ScenarioService } from '@/application/scenarios/scenario-service';
import { ConsumerService } from '@/application/simulation/consumer-service';
import { MessagePublisher } from '@/application/simulation/message-publisher';
import { ProducerService } from '@/application/simulation/producer-service';
import { GetTopology } from '@/application/topology/get-topology';
import { TopologyTransfer } from '@/application/topology/topology-transfer';
import { loadConfig, type AppConfig } from '@/infrastructure/config/env';
import { InMemoryEventLog } from '@/infrastructure/events/in-memory-event-log';
import { JsonStateFile } from '@/infrastructure/persistence/json-state-file';
import { StateStore } from '@/infrastructure/persistence/state-store';
import { AmqpMessageBus } from '@/infrastructure/rabbitmq/amqp-message-bus';
import { CounterRateTracker } from '@/infrastructure/rabbitmq/counter-rate-tracker';
import { ManagementBrokerAdmin } from '@/infrastructure/rabbitmq/management-broker-admin';
import { ManagementClient } from '@/infrastructure/rabbitmq/management-client';
import { NodeScheduler } from '@/infrastructure/system/node-scheduler';
import { mathRandomness, shortIdGenerator, systemClock } from '@/infrastructure/system/system';
import { JsonAuditLog } from '@/infrastructure/audit/json-audit-log';

export interface Container {
  config: AppConfig;
  guard: AccessGuard;
  /** Grava o estado pendente e fecha a conexão AMQP. */
  shutdown(): Promise<void>;
  flushState(): void;
  admin: BrokerAdmin;
  bus: MessageBus;
  audit: AuditLog;
  events: EventLog;
  exchanges: ExchangeService;
  queues: QueueService;
  mover: MessageMover;
  bindings: BindingService;
  publisher: MessagePublisher;
  producers: ProducerService;
  consumers: ConsumerService;
  layout: LayoutService;
  topology: GetTopology;
  transfer: TopologyTransfer;
  scenarios: ScenarioService;
  lifecycle: ApplicationLifecycle;
}

/** Composition root: o único lugar que conhece as implementações concretas. */
function createContainer(): Container {
  const config = loadConfig();
  const scheduler = new NodeScheduler();
  const events = new InMemoryEventLog();
  const store = new StateStore(new JsonStateFile(path.join(config.dataDir, 'state.json')));

  const admin = new ManagementBrokerAdmin(new ManagementClient(config.management), new CounterRateTracker(), { cacheMs: config.management.cacheMs });
  const bus = new AmqpMessageBus(config.amqp);
  const guard = new AccessGuard(config.access, store.managed, admin, systemClock);
  const audit = new JsonAuditLog(config.auditLogFile);

  const publisher = new MessagePublisher(bus, guard, events);
  const producers = new ProducerService({
    repository: store.producers,
    publisher,
    guard,
    scheduler,
    events,
    ids: shortIdGenerator,
    clock: systemClock,
    random: mathRandomness,
  });
  const consumers = new ConsumerService({
    repository: store.consumers,
    bus,
    guard,
    scheduler,
    events,
    ids: shortIdGenerator,
    random: mathRandomness,
  });

  const exchanges = new ExchangeService(admin, guard, events);
  const bindings = new BindingService(admin, guard, events);
  const queues = new QueueService(admin, guard, exchanges, bindings, events, [producers]);
  const mover = new MessageMover(bus, admin, guard, events);
  const layout = new LayoutService(store.layout);

  const topology = new GetTopology({
    admin,
    guard,
    settings: { vhost: config.management.vhost, managementUiUrl: config.managementUiUrl },
    bus,
    producers,
    consumers,
    inflight: consumers,
    layout,
    view: config.view,
    connectionName: config.amqp.connectionName,
  });
  const transfer = new TopologyTransfer({
    topology,
    admin,
    guard,
    exchanges,
    queues,
    bindings,
    producers,
    consumers,
    layout,
    vhost: config.management.vhost,
    now: () => systemClock.now(),
  });
  const scenarios = new ScenarioService(SCENARIOS, { exchanges, queues, bindings, producers, consumers, layout }, new BrokerReset(admin, guard), async (kind, name) => guard.isManaged(kind, name) || (await admin.exists(kind, name)));
  const lifecycle = new ApplicationLifecycle({ bus, guard, events, producers, consumers });

  const flushState = () => store.flush();
  const shutdown = async () => {
    flushState();
    await Promise.all([bus.close(), audit.flush()]);
  };

  return { config, guard, shutdown, flushState, admin, bus, audit, events, exchanges, queues, mover, bindings, publisher, producers, consumers, layout, topology, transfer, scenarios, lifecycle };
}

/**
 * Singleton por processo. Guardado em `globalThis` porque o Next.js pode carregar
 * este módulo mais de uma vez (instrumentation, route handlers, HMR em dev),
 * e a simulação (conexão AMQP, timers) precisa ser única.
 */
const globalKey = Symbol.for('rabbitmq-flow.container');
type GlobalWithContainer = typeof globalThis & { [globalKey]?: Container };

export function getContainer(): Container {
  const g = globalThis as GlobalWithContainer;
  g[globalKey] ??= createContainer();
  return g[globalKey];
}
