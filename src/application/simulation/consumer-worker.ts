import { previewPayload } from '@/domain/events/app-event';
import { decideOutcome, recordOutcome, recordReceived, type Consumer, type DeliveryOutcome, type Randomness } from '@/domain/simulation';
import { errorMessage } from '@/domain/shared/errors';
import { msg, type Message } from '@/i18n';
import type { ConsumerRepository, Delivery, EventLog, Scheduler, Subscription } from '../ports';

const OUTCOME_EVENT = {
  ack: { type: 'acked', message: (queue: string) => msg('event.acked', { queue }) },
  requeue: { type: 'requeued', message: (queue: string) => msg('event.requeued', { queue }) },
  reject: { type: 'rejected', message: () => msg('event.rejected') },
} as const satisfies Record<DeliveryOutcome, unknown>;

export interface ConsumerWorkerDeps {
  repository: ConsumerRepository;
  events: EventLog;
  scheduler: Scheduler;
  random: Randomness;
}

/**
 * Processa as entregas de um consumer ativo: simula o tempo de processamento
 * e decide ack / nack conforme a taxa de falha configurada.
 */
export class ConsumerWorker {
  private subscription: Subscription | null = null;
  private inflightCount = 0;

  constructor(
    readonly consumerId: string,
    readonly queue: string,
    private readonly deps: ConsumerWorkerDeps,
  ) {}

  get inflight(): number {
    return this.inflightCount;
  }

  attach(subscription: Subscription): void {
    this.subscription = subscription;
  }

  async close(): Promise<void> {
    await this.subscription?.close().catch(() => undefined);
  }

  handle(delivery: Delivery): void {
    const consumer = this.update((c) => ({ ...c, stats: recordReceived(c.stats) }));
    if (!consumer) return;
    this.deps.events.record({
      type: 'consumed',
      source: consumer.name,
      message: describeDelivery(this.queue, delivery),
      payload: previewPayload(delivery.payload),
    });

    if (consumer.autoAck) {
      this.update((c) => ({ ...c, stats: recordOutcome(c.stats, 'ack') }));
      return;
    }

    this.inflightCount++;
    this.deps.scheduler.after(consumer.processingMs, () => this.settle(delivery));
  }

  private settle(delivery: Delivery): void {
    // Canal fechado: o broker devolve a mensagem para a fila sozinho.
    if (!this.subscription?.isOpen) return;
    this.inflightCount = Math.max(0, this.inflightCount - 1);
    const consumer = this.deps.repository.find(this.consumerId);
    if (!consumer) return;

    const outcome = decideOutcome(consumer, this.deps.random);
    try {
      if (outcome === 'ack') delivery.ack();
      else delivery.nack(outcome === 'requeue');
    } catch (error) {
      this.deps.events.record({ type: 'error', source: consumer.name, message: errorMessage(error) });
      return;
    }
    this.update((c) => ({ ...c, stats: recordOutcome(c.stats, outcome) }));
    const event = OUTCOME_EVENT[outcome];
    this.deps.events.record({ type: event.type, source: consumer.name, message: event.message(this.queue) });
  }

  private update(fn: (consumer: Consumer) => Consumer): Consumer | undefined {
    const current = this.deps.repository.find(this.consumerId);
    if (!current) return undefined;
    const next = fn(current);
    this.deps.repository.save(next);
    return next;
  }
}

function describeDelivery(queue: string, delivery: Delivery): Message {
  const redelivered = delivery.redelivered ? ' (redelivered)' : '';
  const death = delivery.deaths[0];
  if (!death) return msg('event.consumed', { queue, redelivered });
  return msg('event.consumedDeadLettered', { queue, redelivered, reason: death.reason, deathQueue: death.queue, count: death.count });
}
