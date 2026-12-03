import type { MessageKey } from '@/i18n';
import type { Topology } from '@/shared/contracts';
import { COLORS, NODE_COLORS } from './theme';

/**
 * Papel de uma fila no fluxo, inferido pela origem das mensagens:
 * - main: recebe pelo caminho de entrada (producers / exchanges que não são só DLX);
 * - deadLetter: recebe apenas mensagens mortas (via DLX);
 * - retry: dead letter que devolve as mensagens após o TTL (tem TTL + DLX própria).
 */
export type QueueRole = 'main' | 'deadLetter' | 'retry';

export const QUEUE_ROLE_STYLE: Record<QueueRole, { label: MessageKey; color: string }> = {
  main: { label: 'role.queue', color: NODE_COLORS.queue },
  deadLetter: { label: 'role.deadLetter', color: COLORS.red },
  retry: { label: 'role.retry', color: COLORS.violet },
};

export function classifyQueues(topology: Topology): Map<string, QueueRole> {
  const deadLetterExchanges = new Set(topology.queues.map((q) => q.deadLetterExchange).filter((x): x is string => !!x));
  const publishedExchanges = new Set(topology.producers.filter((p) => p.target?.type === 'exchange').map((p) => p.target!.name));
  const publishedQueues = new Set(topology.producers.filter((p) => p.target?.type === 'queue').map((p) => p.target!.name));

  // Exchanges que alimentam cada destino (inclui bindings exchange → exchange).
  const sources = new Map<string, string[]>();
  for (const b of topology.bindings) {
    const key = `${b.destinationType}:${b.destination}`;
    sources.set(key, [...(sources.get(key) ?? []), b.source]);
  }

  // Exchange de entrada: alguém publica nela, ou é uma raiz (nada a montante) que não serve de DLX.
  // Exchanges intermediárias herdam o papel de quem as alimenta (via `upstream`).
  const isEntry = (exchange: string) =>
    publishedExchanges.has(exchange) || (!deadLetterExchanges.has(exchange) && !sources.has(`exchange:${exchange}`));

  /** Percorre as exchanges a montante de um destino (com proteção contra ciclos). */
  const upstream = (key: string): Set<string> => {
    const seen = new Set<string>();
    const stack = [...(sources.get(key) ?? [])];
    while (stack.length) {
      const exchange = stack.pop()!;
      if (seen.has(exchange)) continue;
      seen.add(exchange);
      stack.push(...(sources.get(`exchange:${exchange}`) ?? []));
    }
    return seen;
  };

  const roles = new Map<string, QueueRole>();
  for (const queue of topology.queues) {
    const feeders = [...upstream(`queue:${queue.name}`)];
    const fedByDeadLetter = feeders.some((e) => deadLetterExchanges.has(e));
    const fedByEntry = publishedQueues.has(queue.name) || feeders.some(isEntry);
    if (!fedByDeadLetter || fedByEntry) roles.set(queue.name, 'main');
    else roles.set(queue.name, queue.messageTtl !== null && queue.deadLetterExchange ? 'retry' : 'deadLetter');
  }
  return roles;
}
