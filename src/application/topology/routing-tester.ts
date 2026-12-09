import { simulateRouting, type RoutingInput } from '@/domain/broker';
import { matchesAnyGlob } from '@/domain/shared/patterns';
import type { RoutingTestResult } from '@/shared/contracts';
import type { BrokerAdmin } from '../ports';

/**
 * Testa para quais filas uma mensagem iria, sem publicar nada (só leituras da Management API).
 * A simulação usa a topologia inteira (o caminho real pode passar por recursos ocultos), mas a
 * resposta nunca revela nomes fora de `VISIBLE_RESOURCES`: só a quantidade de filas ocultas.
 */
export class RoutingTester {
  constructor(
    private readonly admin: BrokerAdmin,
    private readonly visible: readonly string[],
  ) {}

  async test(input: RoutingInput): Promise<RoutingTestResult> {
    const shown = (name: string) => name === '' || this.visible.length === 0 || matchesAnyGlob(this.visible, name);
    if (!shown(input.exchange)) return { queues: [], steps: [], reason: 'exchangeNotFound', nearMisses: [], hidden: 0 };

    const [exchanges, queues, bindings] = await Promise.all([
      this.admin.listExchanges({ includeSystem: true }),
      this.admin.listQueues(),
      this.admin.listBindings(),
    ]);
    // Visibilidade também entra na simulação: filas ocultas não concorrem a quase-acerto nem
    // respondem pela default exchange (senão adivinhar um nome oculto revelaria que ele existe).
    const result = simulateRouting({ exchanges, queues, bindings }, input, { isVisible: shown });
    const visibleQueues = result.queues.filter(shown);
    return {
      queues: visibleQueues,
      steps: result.steps.filter((s) => shown(s.from) && shown(s.to)),
      reason: result.reason,
      nearMisses: result.nearMisses.filter((n) => shown(n.source) && shown(n.destination)),
      hidden: result.queues.length - visibleQueues.length,
    };
  }
}
