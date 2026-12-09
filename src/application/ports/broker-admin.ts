import type { ResourceKind } from '@/domain/access';
import type {
  Binding,
  BindingRef,
  BindingSpec,
  BrokerDiagnostics,
  BrokerOverview,
  ClientActivity,
  DeadLetterSpec,
  Exchange,
  ExchangeSpec,
  PeekedMessage,
  Policy,
  Queue,
  QueueSpec,
} from '@/domain/broker';

/**
 * Administração do broker (topologia). Implementado sobre a Management HTTP API.
 * Valores de tempo real (mensagens prontas, consumidores) vêm do `MessageBus`.
 */
export interface BrokerAdmin {
  listExchanges(options?: { includeSystem?: boolean }): Promise<Exchange[]>;
  listQueues(): Promise<Queue[]>;
  listBindings(): Promise<Binding[]>;
  /**
   * Conexões, canais e consumers de aplicações no vhost. Sem permissão para ver conexões
   * de outros usuários (tag `monitoring`), devolve só o que o usuário enxerga.
   */
  listClientActivity(): Promise<ClientActivity>;
  overview(): Promise<BrokerOverview>;
  /** Policies do vhost. */
  listPolicies(): Promise<Policy[]>;
  /**
   * Nós, conexões do vhost e churn do cluster, para o painel de saúde. Partes que o usuário
   * não pode ler (sem a tag `monitoring`) vêm `null` em vez de erro.
   */
  diagnostics(): Promise<BrokerDiagnostics>;
  exists(kind: ResourceKind, name: string): Promise<boolean>;
  /** Policy aplicada à fila (`null` se nenhuma). */
  queuePolicy(name: string): Promise<string | null>;

  declareExchange(spec: ExchangeSpec): Promise<void>;
  /** Com `ifUnused`, o broker recusa apagar se houver bindings. */
  deleteExchange(name: string, options?: { ifUnused?: boolean }): Promise<void>;

  declareQueue(spec: Omit<QueueSpec, 'deadLetter'>): Promise<void>;
  /** Com `ifEmpty`/`ifUnused`, o broker recusa apagar fila com mensagens/consumers. */
  deleteQueue(name: string, options?: { ifEmpty?: boolean; ifUnused?: boolean }): Promise<void>;
  purgeQueue(name: string): Promise<void>;
  peekQueue(name: string, count: number): Promise<PeekedMessage[]>;

  setDeadLetter(queue: string, spec: DeadLetterSpec): Promise<void>;
  removeDeadLetter(queue: string): Promise<void>;
  /** Filas com dead-letter configurada por este app (policies). */
  listDeadLetterQueues(): Promise<string[]>;

  bind(spec: BindingSpec): Promise<void>;
  unbind(ref: BindingRef): Promise<void>;
}
