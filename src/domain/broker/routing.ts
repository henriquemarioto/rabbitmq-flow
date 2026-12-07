import { levenshtein } from '../shared/strings';
import type { Binding } from './binding';
import { DEFAULT_EXCHANGE_NAME, type Exchange } from './exchange';

/** Valor de header de mensagem aceito pelo simulador. */
export type HeaderValue = string | number | boolean;

export interface RoutingModel {
  /** Inclui as exchanges de sistema (`amq.*`); a default (`""`) é tratada à parte. */
  exchanges: readonly Exchange[];
  queues: readonly { name: string }[];
  bindings: readonly Binding[];
}

export interface RoutingInput {
  exchange: string;
  routingKey: string;
  headers: Readonly<Record<string, HeaderValue>>;
}

/** Um salto do caminho: binding, alternate exchange ou entrega direta pela default exchange. */
export interface RoutingStep {
  from: string;
  to: string;
  toType: 'queue' | 'exchange';
  via: 'binding' | 'alternate' | 'default';
  bindingKey?: string;
  propertiesKey?: string;
}

export type RoutingFailure = 'exchangeNotFound' | 'internalExchange' | 'noBindings' | 'noMatch';

/** Binding da exchange publicada que quase casou (para explicar por que nada foi roteado). */
export interface NearMiss {
  source: string;
  destination: string;
  destinationType: 'queue' | 'exchange';
  /** Binding key (direct/topic), resumo dos argumentos (headers) ou nome da fila (default exchange). */
  bindingKey: string;
  /** Quanto falta para casar: edições na chave, ou pares de header que não casaram. */
  distance: number;
}

export interface RoutingResult {
  queues: string[];
  steps: RoutingStep[];
  /** Por que nenhuma fila recebeu a mensagem (`null` quando alguma recebeu). */
  reason: RoutingFailure | null;
  nearMisses: NearMiss[];
}

export const MAX_NEAR_MISSES = 5;

/**
 * Simula como o broker roteia uma mensagem, sem publicá-la:
 * - default exchange: entrega na fila de nome igual à routing key;
 * - direct: igualdade; fanout: todos os bindings; topic: `*` = uma palavra, `#` = zero ou mais;
 * - headers: `x-match` all/any (e as variantes `-with-x`);
 * - bindings entre exchanges são seguidos (com proteção contra ciclos);
 * - a alternate exchange recebe a mensagem quando nenhum binding da exchange casa (regra do RabbitMQ),
 *   inclusive em cadeia.
 * Aproximação: valores de header são comparados como texto (o formulário só produz texto).
 */
export function simulateRouting(model: RoutingModel, input: RoutingInput): RoutingResult {
  const queueNames = new Set(model.queues.map((q) => q.name));

  if (input.exchange === DEFAULT_EXCHANGE_NAME) {
    if (queueNames.has(input.routingKey)) {
      return { queues: [input.routingKey], steps: [{ from: '', to: input.routingKey, toType: 'queue', via: 'default' }], reason: null, nearMisses: [] };
    }
    return { queues: [], steps: [], reason: 'noMatch', nearMisses: closestQueues(model.queues, input.routingKey) };
  }

  const exchanges = new Map(model.exchanges.map((e) => [e.name, e]));
  const start = exchanges.get(input.exchange);
  if (!start) return { queues: [], steps: [], reason: 'exchangeNotFound', nearMisses: [] };
  // O broker recusa publicação direta em exchange interna.
  if (start.internal) return { queues: [], steps: [], reason: 'internalExchange', nearMisses: [] };

  const bindingsBySource = new Map<string, Binding[]>();
  for (const b of model.bindings) {
    if (b.source === DEFAULT_EXCHANGE_NAME) continue;
    bindingsBySource.set(b.source, [...(bindingsBySource.get(b.source) ?? []), b]);
  }

  const queues = new Set<string>();
  const steps: RoutingStep[] = [];
  const visited = new Set<string>();
  const pending = [start.name];
  while (pending.length) {
    const name = pending.shift() as string;
    if (visited.has(name)) continue;
    visited.add(name);
    const exchange = exchanges.get(name);
    if (!exchange) continue;
    const matched = (bindingsBySource.get(name) ?? []).filter((b) => bindingMatches(exchange, b, input));
    for (const b of matched) {
      steps.push({ from: name, to: b.destination, toType: b.destinationType, via: 'binding', bindingKey: keyLabel(exchange, b), propertiesKey: b.propertiesKey });
      if (b.destinationType === 'queue') {
        if (queueNames.has(b.destination)) queues.add(b.destination);
      } else {
        pending.push(b.destination);
      }
    }
    if (matched.length === 0 && exchange.alternateExchange && exchanges.has(exchange.alternateExchange)) {
      steps.push({ from: name, to: exchange.alternateExchange, toType: 'exchange', via: 'alternate' });
      pending.push(exchange.alternateExchange);
    }
  }

  if (queues.size > 0) return { queues: [...queues], steps, reason: null, nearMisses: [] };
  const own = bindingsBySource.get(start.name) ?? [];
  const reason: RoutingFailure = own.length === 0 && !start.alternateExchange ? 'noBindings' : 'noMatch';
  return { queues: [], steps, reason, nearMisses: nearMisses(start, own, input) };
}

function bindingMatches(exchange: Exchange, binding: Binding, input: RoutingInput): boolean {
  switch (exchange.type) {
    case 'fanout':
      return true;
    case 'direct':
      return binding.routingKey === input.routingKey;
    case 'topic':
      return topicMatches(binding.routingKey, input.routingKey);
    case 'headers':
      return headersMatch(binding.arguments, input.headers).matches;
  }
}

/** Palavras de uma chave de tópico: a chave vazia tem zero palavras. */
const words = (key: string): string[] => (key === '' ? [] : key.split('.'));

/**
 * Casamento de tópico por programação dinâmica (sem regex: chaves com caracteres especiais
 * não viram padrões e não há backtracking exponencial com muitos `#`).
 */
export function topicMatches(pattern: string, routingKey: string): boolean {
  const p = words(pattern);
  const k = words(routingKey);
  // can[j] = o prefixo do padrão já processado casa com as j primeiras palavras da chave.
  let can = Array.from({ length: k.length + 1 }, (_, j) => j === 0);
  for (const word of p) {
    const next = Array.from({ length: k.length + 1 }, () => false);
    for (let j = 0; j <= k.length; j++) {
      if (word === '#') {
        // `#` consome zero palavras (can[j]) ou mais uma (next[j - 1]).
        next[j] = (can[j] ?? false) || (j > 0 && (next[j - 1] ?? false));
      } else if (j > 0 && (can[j - 1] ?? false)) {
        next[j] = word === '*' || word === k[j - 1];
      }
    }
    can = next;
  }
  return can[k.length] ?? false;
}

const X_MATCH = 'x-match';

/** Pares de header exigidos pelo binding e quantos a mensagem satisfaz. */
export function headersMatch(args: Readonly<Record<string, unknown>>, headers: RoutingInput['headers']): { matches: boolean; matched: number; required: number } {
  const mode = String(args[X_MATCH] ?? 'all');
  const withX = mode.endsWith('-with-x');
  const any = mode.startsWith('any');
  // Chaves `x-` são ignoradas, a não ser nas variantes `-with-x` (o próprio x-match nunca conta).
  const pairs = Object.entries(args).filter(([key]) => key !== X_MATCH && (withX || !key.startsWith('x-')));
  const matched = pairs.filter(([key, expected]) => {
    if (!(key in headers)) return false;
    // Valor nulo no binding = basta o header existir.
    if (expected === null || expected === undefined) return true;
    return String(headers[key]) === String(expected);
  }).length;
  const matches = any ? matched > 0 : matched === pairs.length;
  return { matches, matched, required: pairs.length };
}

function keyLabel(exchange: Exchange, binding: Binding): string {
  if (exchange.type === 'headers') return headersLabel(binding.arguments);
  if (exchange.type === 'fanout') return '';
  return binding.routingKey;
}

function headersLabel(args: Readonly<Record<string, unknown>>): string {
  const entries = Object.entries(args).filter(([key]) => key !== X_MATCH);
  return `${String(args[X_MATCH] ?? 'all')}: ${entries.map(([key, value]) => `${key}=${String(value)}`).join(', ')}`;
}

function nearMisses(exchange: Exchange, bindings: readonly Binding[], input: RoutingInput): NearMiss[] {
  if (exchange.type === 'fanout') return [];
  const ranked = bindings.map((b) => {
    if (exchange.type === 'headers') {
      const { matched, required } = headersMatch(b.arguments, input.headers);
      return { binding: b, label: headersLabel(b.arguments), distance: required - matched, score: -matched };
    }
    const distance = levenshtein(b.routingKey, input.routingKey);
    return { binding: b, label: b.routingKey, distance, score: distance };
  });
  return ranked
    .sort((a, b) => a.score - b.score || a.distance - b.distance || a.label.localeCompare(b.label))
    .slice(0, MAX_NEAR_MISSES)
    .map(({ binding, label, distance }) => ({
      source: exchange.name,
      destination: binding.destination,
      destinationType: binding.destinationType,
      bindingKey: label,
      distance,
    }));
}

/** Na default exchange, o "binding" é o nome da fila: sugere as filas de nome mais parecido. */
function closestQueues(queues: RoutingModel['queues'], routingKey: string): NearMiss[] {
  return queues
    .map((q) => ({ name: q.name, distance: levenshtein(q.name, routingKey) }))
    .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name))
    .slice(0, MAX_NEAR_MISSES)
    .map(({ name, distance }) => ({ source: '', destination: name, destinationType: 'queue', bindingKey: name, distance }));
}
