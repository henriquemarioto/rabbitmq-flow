import type { ExchangeSpec } from '@/domain/broker';
import { msg, type Message } from '@/i18n';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin, EventLog } from '../ports';

export class ExchangeService {
  constructor(
    private readonly admin: BrokerAdmin,
    private readonly guard: AccessGuard,
    private readonly events: EventLog,
  ) {}

  async create(spec: ExchangeSpec): Promise<void> {
    const reservation = await this.guard.beforeCreate('exchange', spec.name);
    if (spec.alternateExchange) await this.guard.assertCanTarget('exchange', spec.alternateExchange);
    await this.admin.declareExchange(spec);
    reservation.commit();
    this.log(msg('event.exchangeCreated', { name: spec.name, type: spec.type }));
  }

  /** `confirm` precisa repetir o nome da exchange. */
  async delete(name: string, confirm: string | null): Promise<void> {
    this.guard.assertCanDestroy('exchange', name, confirm);
    await this.admin.deleteExchange(name);
    this.guard.forget('exchange', name);
    this.log(msg('event.exchangeDeleted', { name }));
  }

  private log(message: Message): void {
    this.events.record({ type: 'info', source: 'admin', message });
  }
}
