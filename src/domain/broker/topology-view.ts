import { matchesAnyGlob, searchMatcher } from '../shared/patterns';
import type { Binding } from './binding';
import type { Exchange } from './exchange';
import type { Queue } from './queue';

export interface BrokerResources {
  exchanges: Exchange[];
  queues: Queue[];
  bindings: Binding[];
}

export interface ViewOptions {
  /** Globs do servidor (`VISIBLE_RESOURCES`): o que não casa nunca aparece. Vazio = tudo. */
  visible: readonly string[];
  /** Termos de busca do usuário (ver `searchMatcher`). Vazio = sem busca. */
  search: readonly string[];
  /** Mostrar só o que foi criado por este app. */
  managedOnly: boolean;
  managed: { exchanges: ReadonlySet<string>; queues: ReadonlySet<string> };
  /** Máximo de filas + exchanges devolvidas (protege o navegador em vhosts grandes). */
  limit: number;
}

export interface ResourceView extends BrokerResources {
  /** Quantos recursos ficaram de fora por causa do `limit`. */
  hidden: { exchanges: number; queues: number };
}

/**
 * Recorta a topologia para exibição:
 * 1. aplica os padrões visíveis do servidor e o "só criados aqui";
 * 2. aplica a busca, incluindo os vizinhos diretos do que casou (bindings, DLX, alternate exchange),
 *    para que o fluxo do recurso buscado apareça inteiro;
 * 3. trunca em `limit`, priorizando recursos do app, filas com mais mensagens e as exchanges ligadas a elas.
 */
export function selectView(resources: BrokerResources, options: ViewOptions): ResourceView {
  const { managed } = options;
  const allowed = (kind: 'exchange' | 'queue', name: string) =>
    (!options.visible.length || matchesAnyGlob(options.visible, name)) &&
    (!options.managedOnly || (kind === 'queue' ? managed.queues : managed.exchanges).has(name));

  let exchanges = resources.exchanges.filter((e) => allowed('exchange', e.name));
  let queues = resources.queues.filter((q) => allowed('queue', q.name));

  if (options.search.length) {
    const matches = searchMatcher(options.search);
    const keepE = new Set(exchanges.filter((e) => matches(e.name)).map((e) => e.name));
    const keepQ = new Set(queues.filter((q) => matches(q.name)).map((q) => q.name));
    const matchedE = new Set(keepE);
    const matchedQ = new Set(keepQ);
    for (const b of resources.bindings) {
      const destinationMatched = b.destinationType === 'queue' ? matchedQ.has(b.destination) : matchedE.has(b.destination);
      if (destinationMatched) keepE.add(b.source);
      if (matchedE.has(b.source)) (b.destinationType === 'queue' ? keepQ : keepE).add(b.destination);
    }
    for (const q of queues) if (matchedQ.has(q.name) && q.deadLetterExchange) keepE.add(q.deadLetterExchange);
    for (const e of exchanges) if (matchedE.has(e.name) && e.alternateExchange) keepE.add(e.alternateExchange);
    exchanges = exchanges.filter((e) => keepE.has(e.name));
    queues = queues.filter((q) => keepQ.has(q.name));
  }

  const total = exchanges.length + queues.length;
  const limit = Math.max(0, options.limit);
  let hidden = { exchanges: 0, queues: 0 };
  if (total > limit) {
    const kept = truncate(exchanges, queues, resources.bindings, managed, limit);
    hidden = { exchanges: exchanges.length - kept.exchanges.size, queues: queues.length - kept.queues.size };
    exchanges = exchanges.filter((e) => kept.exchanges.has(e.name));
    queues = queues.filter((q) => kept.queues.has(q.name));
  }

  const exchangeNames = new Set(exchanges.map((e) => e.name));
  const queueNames = new Set(queues.map((q) => q.name));
  const bindings = resources.bindings.filter(
    (b) => exchangeNames.has(b.source) && (b.destinationType === 'queue' ? queueNames : exchangeNames).has(b.destination),
  );
  return { exchanges, queues, bindings, hidden };
}

function truncate(
  exchanges: readonly Exchange[],
  queues: readonly Queue[],
  bindings: readonly Binding[],
  managed: ViewOptions['managed'],
  limit: number,
) {
  const kept = { exchanges: new Set<string>(), queues: new Set<string>() };
  const size = () => kept.exchanges.size + kept.queues.size;
  const take = (kind: 'exchanges' | 'queues', name: string) => {
    if (size() < limit) kept[kind].add(name);
  };

  for (const q of queues) if (managed.queues.has(q.name)) take('queues', q.name);
  for (const e of exchanges) if (managed.exchanges.has(e.name)) take('exchanges', e.name);

  // Filas mais cheias primeiro; cada fila puxa as exchanges que a alimentam.
  const sources = new Map<string, string[]>();
  for (const b of bindings) if (b.destinationType === 'queue') sources.set(b.destination, [...(sources.get(b.destination) ?? []), b.source]);
  const available = new Set(exchanges.map((e) => e.name));
  const byMessages = [...queues].sort((a, b) => b.messages - a.messages || a.name.localeCompare(b.name));
  for (const q of byMessages) {
    take('queues', q.name);
    for (const source of sources.get(q.name) ?? []) if (available.has(source)) take('exchanges', source);
  }
  for (const e of exchanges) take('exchanges', e.name);
  return kept;
}
