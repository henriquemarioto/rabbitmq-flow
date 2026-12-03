import type { BindingRef, BindingSpec } from '@/domain/broker';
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
    this.log(`Binding ${spec.source} → ${spec.destination} (rk="${spec.routingKey}")`);
  }

  async delete(ref: BindingRef): Promise<void> {
    this.assertCanChange(ref);
    await this.admin.unbind(ref);
    this.log(`Binding ${ref.source} → ${ref.destination} removido`);
  }

  /** Um binding muda o roteamento da origem e o tráfego do destino: ambos precisam poder ser alterados. */
  private assertCanChange(ref: Pick<BindingSpec, 'source' | 'destination' | 'destinationType'>): void {
    this.guard.assertCanModify('exchange', ref.source);
    this.guard.assertCanModify(ref.destinationType === 'exchange' ? 'exchange' : 'queue', ref.destination);
  }

  private log(text: string): void {
    this.events.record({ type: 'info', source: 'admin', text });
  }
}
