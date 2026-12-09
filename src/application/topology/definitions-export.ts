import { toDefinitions, type Definitions } from '@/domain/broker';
import type { BrokerAdmin, DefinitionsReader } from '../ports';
import { visibleResources } from './visible-resources';

/**
 * Exporta a topologia do vhost no formato `definitions.json` do RabbitMQ (só leituras).
 * Respeita `VISIBLE_RESOURCES`: o arquivo nunca contém recursos que o canvas esconde.
 */
export class DefinitionsExport implements DefinitionsReader {
  constructor(
    private readonly admin: BrokerAdmin,
    private readonly vhost: string,
    private readonly visible: readonly string[],
  ) {}

  async read(): Promise<Definitions> {
    const [overview, exchanges, queues, bindings, policies] = await Promise.all([
      this.admin.overview(),
      this.admin.listExchanges(),
      this.admin.listQueues(),
      this.admin.listBindings(),
      this.admin.listPolicies(),
    ]);
    const shown = visibleResources({ exchanges, queues, bindings, policies }, this.visible);
    return toDefinitions({ version: overview.version, vhost: this.vhost, ...shown });
  }
}
