import { evaluateHealth } from '@/domain/broker';
import type { HealthReport } from '@/shared/contracts';
import type { BrokerAdmin, Clock } from '../ports';
import { visibleResources } from '../topology/visible-resources';

/**
 * Painel de saúde do broker e do vhost: só leituras da Management API, nada é alterado.
 * Filas, exchanges e policies fora de `VISIBLE_RESOURCES` não entram nas verificações
 * (nem os nomes, nem as contagens).
 */
export class HealthService {
  constructor(
    private readonly admin: BrokerAdmin,
    private readonly visible: readonly string[],
    private readonly clock: Clock,
  ) {}

  async report(): Promise<HealthReport> {
    const [diagnostics, exchanges, queues, bindings, policies] = await Promise.all([
      this.admin.diagnostics(),
      this.admin.listExchanges(),
      this.admin.listQueues(),
      this.admin.listBindings(),
      this.admin.listPolicies(),
    ]);
    const shown = visibleResources({ exchanges, queues, bindings, policies }, this.visible);
    return {
      generatedAt: this.clock.now().toISOString(),
      version: diagnostics.version,
      // Bindings sem recorte: uma exchange visível ligada só a filas ocultas não está "sem bindings",
      // e uma DLQ visível alimentada por DLX oculta continua sendo DLQ. Nenhum nome oculto sai daqui:
      // os recursos listados vêm só de `shown`.
      checks: evaluateHealth({ diagnostics, ...shown, bindings }),
      permissions: { nodes: diagnostics.nodes !== null, connections: diagnostics.connections !== null },
    };
  }
}
