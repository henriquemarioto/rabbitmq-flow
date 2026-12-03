import { previewPayload } from '@/domain/events/app-event';
import type { OutgoingMessage } from '@/domain/broker';
import { msg } from '@/i18n';
import type { AccessGuard } from '../access/access-guard';
import type { EventLog, MessageBus } from '../ports';

/** Publica uma mensagem e registra o evento no log. */
export class MessagePublisher {
  constructor(
    private readonly bus: MessageBus,
    private readonly guard: AccessGuard,
    private readonly events: EventLog,
  ) {}

  /** Só publica em destinos que podem ser alterados: nunca injeta mensagens em filas/exchanges externas por padrão. */
  async publish(message: OutgoingMessage, source: string): Promise<void> {
    this.guard.assertCanPublish(message.exchange, message.routingKey);
    await this.bus.publish(message, source);
    this.events.record({
      type: 'published',
      source,
      message: msg('event.published', { exchange: message.exchange || '(default)', routingKey: message.routingKey }),
      payload: previewPayload(message.payload),
    });
  }

  async publishMany(message: OutgoingMessage, source: string, count: number): Promise<void> {
    this.guard.assertCanPublish(message.exchange, message.routingKey);
    for (let i = 0; i < count; i++) await this.publish(message, source);
  }
}
