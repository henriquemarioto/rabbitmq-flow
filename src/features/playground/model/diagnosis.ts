import type { DiagnosisContext } from '@/domain/broker';
import type { Topology } from '@/shared/contracts';

/**
 * Consumers conhecidos de uma fila para o diagnóstico: aplicações reais (Management API)
 * e consumers simulados ativos deste dashboard.
 */
export function queueConsumers(topology: Pick<Topology, 'clients' | 'consumers'>, queue: string): DiagnosisContext['consumers'] {
  const real = topology.clients.flatMap((app) => app.consumes.filter((use) => use.queue === queue).map((use) => ({ prefetch: use.prefetch, ackRequired: use.manualAck })));
  const simulated = topology.consumers.filter((c) => c.queue === queue && c.active).map((c) => ({ prefetch: c.prefetch, ackRequired: !c.autoAck }));
  return [...real, ...simulated];
}
