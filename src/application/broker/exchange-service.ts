import type { ExchangeSpec } from '@/domain/broker';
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
    this.log(`Exchange "${spec.name}" (${spec.type}) criada`);
  }

  /** `confirm` precisa repetir o nome da exchange. */
  async delete(name: string, confirm: string | null): Promise<void> {
    this.guard.assertCanDestroy('exchange', name, confirm);
    await this.admin.deleteExchange(name);
    this.guard.forget('exchange', name);
    this.log(`Exchange "${name}" removida`);
  }

  private log(text: string): void {
    this.events.record({ type: 'info', source: 'admin', text });
  }
}
