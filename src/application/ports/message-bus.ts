import type { DeathRecord, MessageHeaders, MoveResult, OutgoingMessage } from '@/domain/broker';

export interface Delivery {
  payload: string;
  exchange: string;
  routingKey: string;
  redelivered: boolean;
  headers: MessageHeaders;
  deaths: DeathRecord[];
  ack(): void;
  nack(requeue: boolean): void;
}

export interface ConsumeOptions {
  prefetch: number;
  autoAck: boolean;
  tag: string;
}

export interface SubscriptionHandlers {
  onMessage(delivery: Delivery): void;
  /** Broker cancelou o consumo (ex.: fila removida). */
  onCancel(): void;
  onError(error: Error): void;
}

export interface Subscription {
  readonly isOpen: boolean;
  close(): Promise<void>;
}

export interface ReturnedMessage {
  source: string;
  exchange: string;
  routingKey: string;
  payload: string;
}

export interface LiveQueueStats {
  ready: number;
  consumers: number;
}

export interface MessageBusListener {
  onConnectionLost(): void;
  onReconnected(): void;
  /** Mensagem publicada com `mandatory` que não casou com nenhum binding. */
  onReturned(message: ReturnedMessage): void;
}

/** Canal de mensagens (AMQP): publicar, consumir e ler contadores em tempo real. */
export interface MessageBus {
  isConnected(): boolean;
  /** Conecta (com retentativas) e passa a notificar o listener. */
  connect(listener: MessageBusListener): Promise<void>;
  publish(message: OutgoingMessage, source: string): Promise<void>;
  consume(queue: string, options: ConsumeOptions, handlers: SubscriptionHandlers): Promise<Subscription>;
  /** Contagem instantânea (a Management API só atualiza a cada poucos segundos). */
  inspectQueues(names: readonly string[]): Promise<Record<string, LiveQueueStats>>;
  /**
   * Move até `max` mensagens de `source`: cada uma é publicada (mandatory + confirm) na fila escolhida
   * por `destination` e só então removida da origem. As que não têm destino ou voltam do broker
   * são devolvidas à origem no fim (sem reprocessá-las na mesma chamada).
   */
  moveMessages(source: string, options: MoveOptions): Promise<MoveResult>;
  close(): Promise<void>;
}

export interface MoveOptions {
  max: number;
  /** Fila de destino de cada mensagem, ou `null` para mantê-la na origem. */
  destination(message: { deaths: DeathRecord[] }): string | null;
}
