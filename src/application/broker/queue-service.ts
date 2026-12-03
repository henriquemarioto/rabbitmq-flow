import { DLX_POLICY_PREFIX, deadLetterNamesFor, type DeadLetterSpec, type PeekedMessage, type QueueSpec, normalizeQueueSpec } from '@/domain/broker';
import { AppError } from '@/domain/shared/errors';
import { msg, type Message } from '@/i18n';
import { clamp } from '@/domain/shared/math';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin, EventLog } from '../ports';
import type { BindingService } from './binding-service';
import type { ExchangeService } from './exchange-service';

/** Interessados em saber que uma fila deixou de existir (ex.: producers que apontavam para ela). */
export interface QueueDeletionListener {
  onQueueDeleted(queue: string): void;
}

export const PEEK_LIMIT = { min: 1, max: 100 } as const;

export class QueueService {
  constructor(
    private readonly admin: BrokerAdmin,
    private readonly guard: AccessGuard,
    private readonly exchanges: ExchangeService,
    private readonly bindings: BindingService,
    private readonly events: EventLog,
    private readonly deletionListeners: readonly QueueDeletionListener[] = [],
  ) {}

  async create(input: QueueSpec, { withDeadLetterQueue = false } = {}): Promise<void> {
    const { deadLetter, ...spec } = normalizeQueueSpec(input);
    const reservation = await this.guard.beforeCreate('queue', spec.name);
    if (deadLetter) await this.guard.assertCanTarget('exchange', deadLetter.exchange);
    await this.admin.declareQueue(spec);
    reservation.commit();
    this.log(msg('event.queueCreated', { name: spec.name, type: spec.type }));
    if (deadLetter) await this.setDeadLetter(spec.name, deadLetter);
    else if (withDeadLetterQueue) await this.createDeadLetterQueue(spec.name);
  }

  /** `confirm` precisa repetir o nome da fila. */
  async delete(name: string, confirm: string | null): Promise<void> {
    this.guard.assertCanDestroy('queue', name, confirm);
    await this.admin.deleteQueue(name);
    await this.admin.removeDeadLetter(name).catch(() => undefined); // a fila pode não ter DLX
    this.guard.forget('queue', name);
    this.deletionListeners.forEach((listener) => listener.onQueueDeleted(name));
    this.log(msg('event.queueDeleted', { name }));
  }

  /** `confirm` precisa repetir o nome da fila. */
  async purge(name: string, confirm: string | null): Promise<void> {
    this.guard.assertCanDestroy('queue', name, confirm);
    await this.admin.purgeQueue(name);
    this.log(msg('event.queuePurged', { name }));
  }

  /**
   * Lê mensagens sem consumi-las (get + requeue). O requeue marca as mensagens como
   * `redelivered` e pode mudar a ordem, por isso segue as mesmas regras de alteração.
   */
  async peek(name: string, count: number): Promise<PeekedMessage[]> {
    this.guard.assertCanModify('queue', name);
    return this.admin.peekQueue(name, clamp(Math.trunc(count), PEEK_LIMIT.min, PEEK_LIMIT.max));
  }

  async setDeadLetter(queue: string, spec: DeadLetterSpec): Promise<void> {
    this.guard.assertCanModify('queue', queue);
    await this.guard.assertCanTarget('exchange', spec.exchange);
    // O RabbitMQ aplica uma única policy por fila: a de DLX substituiria uma policy existente (TTL, limites, HA...).
    const policy = await this.admin.queuePolicy(queue).catch(() => null);
    if (policy && !policy.startsWith(DLX_POLICY_PREFIX)) {
      throw AppError.precondition(msg('queue.policyConflict', { queue, policy }));
    }
    await this.admin.setDeadLetter(queue, spec);
    this.log(
      spec.routingKey
        ? msg('event.deadLetterSetWithKey', { queue, exchange: spec.exchange, routingKey: spec.routingKey })
        : msg('event.deadLetterSet', { queue, exchange: spec.exchange }),
    );
  }

  async removeDeadLetter(queue: string): Promise<void> {
    this.guard.assertCanModify('queue', queue);
    await this.admin.removeDeadLetter(queue);
    this.log(msg('event.deadLetterRemoved', { queue }));
  }

  /** Atalho didático: cria <fila>.dlx (fanout) + <fila>.dlq e liga a fila original a ela. */
  async createDeadLetterQueue(queue: string): Promise<{ exchange: string; queue: string }> {
    this.guard.assertCanModify('queue', queue);
    const names = deadLetterNamesFor(queue);
    await this.exchanges.create({
      name: names.exchange,
      type: 'fanout',
      durable: true,
      autoDelete: false,
      internal: false,
      alternateExchange: null,
    });
    await this.create(defaultQueueSpec(names.queue));
    await this.bindings.create({ source: names.exchange, destination: names.queue, destinationType: 'queue', routingKey: '', arguments: {} });
    await this.setDeadLetter(queue, { exchange: names.exchange, routingKey: null });
    return names;
  }

  private log(message: Message): void {
    this.events.record({ type: 'info', source: 'admin', message });
  }
}

export function defaultQueueSpec(name: string, overrides: Partial<QueueSpec> = {}): QueueSpec {
  return {
    name,
    type: 'classic',
    durable: true,
    autoDelete: false,
    messageTtl: null,
    maxLength: null,
    overflow: null,
    maxPriority: null,
    deliveryLimit: null,
    singleActiveConsumer: false,
    expires: null,
    deadLetter: null,
    ...overrides,
  };
}
