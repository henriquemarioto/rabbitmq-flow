import type { ResourceKind } from '@/domain/access';
import type {
  Binding,
  BindingRef,
  BindingSpec,
  BrokerOverview,
  DeadLetterSpec,
  Exchange,
  ExchangeSpec,
  PeekedMessage,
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
  overview(): Promise<BrokerOverview>;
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
