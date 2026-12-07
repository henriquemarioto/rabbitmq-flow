import type { Binding, Exchange, Policy, Queue } from '@/domain/broker';
import { matchesAnyGlob } from '@/domain/shared/patterns';

export interface VhostResources {
  exchanges: Exchange[];
  queues: Queue[];
  bindings: Binding[];
  policies: Policy[];
}

/**
 * Recorta os recursos pelos globs de `VISIBLE_RESOURCES` (vazio = tudo), como o canvas e o testador
 * de roteamento: nada fora deles sai do servidor. Bindings só com as duas pontas visíveis (a exchange
 * default é implícita e sempre visível); policies pelo nome, porque o padrão e a definição podem
 * citar recursos ocultos.
 */
export function visibleResources(resources: VhostResources, visible: readonly string[]): VhostResources {
  if (!visible.length) return resources;
  const shown = (name: string) => matchesAnyGlob(visible, name);
  const exchanges = resources.exchanges.filter((e) => shown(e.name));
  const queues = resources.queues.filter((q) => shown(q.name));
  return {
    exchanges,
    queues,
    bindings: resources.bindings.filter((b) => (b.source === '' || shown(b.source)) && shown(b.destination)),
    policies: resources.policies.filter((p) => shown(p.name)),
  };
}
