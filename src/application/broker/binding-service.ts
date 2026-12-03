import type { BindingRef, BindingSpec } from '@/domain/broker';
import { msg, type Message } from '@/i18n';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin, EventLog } from '../ports';

export class BindingService {
  constructor(
    private readonly admin: BrokerAdmin,
    private readonly guard: AccessGuard,
    private readonly events: EventLog,
  ) {}

  async create(spec: BindingSpec): Promise<void> {
    this.assertCanChange(spec);
    await this.admin.bind(spec);
    this.log(msg('event.bindingCreated', { source: spec.source, destination: spec.destination, routingKey: spec.routingKey }));
  }

  async delete(ref: BindingRef): Promise<void> {
    this.assertCanChange(ref);
    await this.admin.unbind(ref);
    this.log(msg('event.bindingDeleted', { source: ref.source, destination: ref.destination }));
  }

  /** Um binding muda o roteamento da origem e o tráfego do destino: ambos precisam poder ser alterados. */
  private assertCanChange(ref: Pick<BindingSpec, 'source' | 'destination' | 'destinationType'>): void {
    this.guard.assertCanModify('exchange', ref.source);
    this.guard.assertCanModify(ref.destinationType === 'exchange' ? 'exchange' : 'queue', ref.destination);
  }

  private log(message: Message): void {
    this.events.record({ type: 'info', source: 'admin', message });
  }
}
