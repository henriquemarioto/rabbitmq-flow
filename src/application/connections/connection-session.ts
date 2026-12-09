import type { ActiveConnectionInfo } from '@/domain/connections';
import type { AccessGuard } from '../access/access-guard';
import type { BindingService } from '../broker/binding-service';
import type { ExchangeService } from '../broker/exchange-service';
import type { MessageMover } from '../broker/message-mover';
import type { QueueService } from '../broker/queue-service';
import type { LayoutService } from '../layout/layout-service';
import type { HealthService } from '../health/health-service';
import type { ApplicationLifecycle } from '../lifecycle';
import type { BrokerAdmin, EventLog, MessageBus } from '../ports';
import type { ScenarioService } from '../scenarios/scenario-service';
import type { ConsumerService } from '../simulation/consumer-service';
import type { MessagePublisher } from '../simulation/message-publisher';
import type { ProducerService } from '../simulation/producer-service';
import type { DefinitionsExport } from '../topology/definitions-export';
import type { GetTopology } from '../topology/get-topology';
import type { QueueHistory } from '../topology/queue-history';
import type { RoutingTester } from '../topology/routing-tester';
import type { TopologyTransfer } from '../topology/topology-transfer';

/**
 * Tudo o que depende da conexão ativa (ADR-0012): proteções, adaptadores do broker,
 * simulação e estado do vhost. Uma sessão por ativação; trocar de conexão descarta a anterior,
 * o que zera naturalmente log de eventos, taxas e caches.
 */
export interface ConnectionSession {
  /** Id da conexão. */
  readonly id: string;
  readonly connection: ActiveConnectionInfo;
  readonly vhost: string;
  readonly guard: AccessGuard;
  readonly admin: BrokerAdmin;
  readonly bus: MessageBus;
  readonly events: EventLog;
  readonly exchanges: ExchangeService;
  readonly queues: QueueService;
  readonly mover: MessageMover;
  readonly bindings: BindingService;
  readonly publisher: MessagePublisher;
  readonly producers: ProducerService;
  readonly consumers: ConsumerService;
  readonly layout: LayoutService;
  readonly topology: GetTopology;
  readonly transfer: TopologyTransfer;
  /** Testador de roteamento (simulação, sem publicar). */
  readonly routing: RoutingTester;
  /** Painel de saúde (só leituras da Management API). */
  readonly health: HealthService;
  /** Exportação `definitions.json` do vhost (também o lado esquerdo do diff de ambientes). */
  readonly definitions: DefinitionsExport;
  /** Histórico recente das filas exibidas (em memória, zera ao trocar de conexão). */
  readonly history: QueueHistory;
  readonly scenarios: ScenarioService;
  readonly lifecycle: ApplicationLifecycle;
  /** Conecta ao broker (com retentativas) e retoma a simulação. */
  start(): Promise<void>;
  /** Suspende a simulação mantendo a intenção, grava o estado e fecha a conexão AMQP. */
  dispose(): Promise<void>;
  /** Grava o estado pendente (síncrono: seguro em `process.on('exit')`). */
  flush(): void;
}
