import 'server-only';
import { randomUUID } from 'node:crypto';
import { AccessGuard } from '@/application/access/access-guard';
import { BindingService } from '@/application/broker/binding-service';
import { BrokerReset } from '@/application/broker/broker-reset';
import { ExchangeService } from '@/application/broker/exchange-service';
import { MessageMover } from '@/application/broker/message-mover';
import { QueueService } from '@/application/broker/queue-service';
import type { ConnectionSession } from '@/application/connections/connection-session';
import { LayoutService } from '@/application/layout/layout-service';
import { ApplicationLifecycle } from '@/application/lifecycle';
import type { ResolvedConnection, SessionFactory } from '@/application/ports';
import { SCENARIOS } from '@/application/scenarios/catalog';
import { ScenarioService } from '@/application/scenarios/scenario-service';
import { ConsumerService } from '@/application/simulation/consumer-service';
import { MessagePublisher } from '@/application/simulation/message-publisher';
import { ProducerService } from '@/application/simulation/producer-service';
import { GetTopology } from '@/application/topology/get-topology';
import { QueueHistory } from '@/application/topology/queue-history';
import { RoutingTester } from '@/application/topology/routing-tester';
import { TopologyTransfer } from '@/application/topology/topology-transfer';
import { buildAmqpUrl, redactCredentials, type ActiveConnectionInfo } from '@/domain/connections';
import type { AppConfig } from '@/infrastructure/config/env';
import { InMemoryEventLog } from '@/infrastructure/events/in-memory-event-log';
import { JsonStateFile } from '@/infrastructure/persistence/json-state-file';
import { connectionStateFile } from '@/infrastructure/persistence/state-paths';
import { StateStore } from '@/infrastructure/persistence/state-store';
import { AmqpMessageBus, type AmqpSocketOptions } from '@/infrastructure/rabbitmq/amqp-message-bus';
import { CounterRateTracker } from '@/infrastructure/rabbitmq/counter-rate-tracker';
import { createHttpTransport } from '@/infrastructure/rabbitmq/http-transport';
import { ManagementBrokerAdmin } from '@/infrastructure/rabbitmq/management-broker-admin';
import { ManagementClient } from '@/infrastructure/rabbitmq/management-client';
import { NodeScheduler } from '@/infrastructure/system/node-scheduler';
import { mathRandomness, shortIdGenerator, systemClock } from '@/infrastructure/system/system';

/** Configuração global de que as sessões precisam. */
export type SessionGlobals = Pick<AppConfig, 'dataDir' | 'view' | 'managementUiUrl' | 'amqpDefaults' | 'managementDefaults'>;

/**
 * Parte do composition root que depende da conexão ativa (ADR-0012): cada ativação
 * cria adaptadores, casos de uso e estado novos para a conexão e o vhost escolhidos.
 */
export function createSessionFactory(globals: SessionGlobals): SessionFactory {
  return { create: (target) => createSession(globals, target) };
}

function createSession(globals: SessionGlobals, target: ResolvedConnection): ConnectionSession {
  const { profile, secret, vhost, access } = target;
  const scheduler = new NodeScheduler();
  const events = new InMemoryEventLog();
  const store = new StateStore(new JsonStateFile(connectionStateFile(globals.dataDir, profile.id, vhost)), vhost);

  // TLS personalizado (CA própria ou sem verificação) exige o transporte sobre node:https.
  const customTls = profile.tls.caPem !== null || profile.tls.skipVerify;
  const management = new ManagementClient({
    url: profile.managementUrl,
    user: secret.managementUser ?? profile.username,
    password: secret.managementPassword ?? secret.password,
    vhost,
    timeoutMs: globals.managementDefaults.timeoutMs,
    ...(customTls ? { transport: createHttpTransport(profile.tls) } : {}),
  });
  const admin = new ManagementBrokerAdmin(management, new CounterRateTracker(), { cacheMs: globals.managementDefaults.cacheMs });

  const url = buildAmqpUrl({ ...profile, vhost }, profile.username, secret.password, profile.heartbeat ?? globals.amqpDefaults.heartbeat);
  const bus = new AmqpMessageBus({
    url,
    redactedUrl: redactCredentials(url),
    connectionName: globals.amqpDefaults.connectionName,
    ...(profile.scheme === 'amqps' && customTls ? { socketOptions: tlsSocketOptions(profile.tls) } : {}),
  });
  const guard = new AccessGuard(access, store.managed, admin, systemClock);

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

  const connection: ActiveConnectionInfo = {
    id: profile.id,
    name: profile.name,
    environment: profile.environment,
    source: profile.source,
    readOnlySource: access.readOnly ? (access.readOnlySource ?? 'global') : null,
    epoch: randomUUID(),
  };
  // MANAGEMENT_UI_URL descreve o broker do `.env`; conexões salvas apontam para a própria Management API.
  const managementUiUrl = profile.source === 'env' ? globals.managementUiUrl : profile.managementUrl;

  const history = new QueueHistory(systemClock);
  const topology = new GetTopology({
    admin,
    guard,
    settings: { vhost, managementUiUrl, connection },
    bus,
    producers,
    consumers,
    inflight: consumers,
    layout,
    view: globals.view,
    connectionName: globals.amqpDefaults.connectionName,
    history,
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
    vhost,
    now: () => systemClock.now(),
  });
  const routing = new RoutingTester(admin, globals.view.visible);
  const scenarios = new ScenarioService(
    SCENARIOS,
    { exchanges, queues, bindings, producers, consumers, layout },
    new BrokerReset(admin, guard),
    async (kind, name) => guard.isManaged(kind, name) || (await admin.exists(kind, name)),
  );
  const lifecycle = new ApplicationLifecycle({ bus, guard, events, producers, consumers });

  return {
    id: profile.id,
    connection,
    vhost,
    guard,
    admin,
    bus,
    events,
    exchanges,
    queues,
    mover,
    bindings,
    publisher,
    producers,
    consumers,
    layout,
    topology,
    transfer,
    routing,
    history,
    scenarios,
    lifecycle,
    start: () => lifecycle.start(),
    flush: () => store.flush(),
    dispose: async () => {
      // A intenção (autoStart/running) fica gravada: reativar a conexão retoma a simulação.
      producers.suspendAll();
      await consumers.suspendAll();
      store.flush();
      await bus.close();
    },
  };
}

function tlsSocketOptions(tls: ResolvedConnection['profile']['tls']): AmqpSocketOptions {
  return { ...(tls.caPem ? { ca: [tls.caPem] } : {}), rejectUnauthorized: !tls.skipVerify };
}
