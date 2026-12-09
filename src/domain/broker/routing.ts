import { levenshteinWithin, type EditMeter } from '../shared/strings';
import type { Binding } from './binding';
import { DEFAULT_EXCHANGE_NAME, exchangeTypeName, isStandardExchangeType, type Exchange } from './exchange';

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

export type RoutingFailure = 'exchangeNotFound' | 'internalExchange' | 'unsupportedType' | 'noBindings' | 'noMatch';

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
  /** Tipo de plugin que o simulador não sabe rotear (só com `reason: 'unsupportedType'`). */
  unsupportedType?: string;
}

/** Opções da simulação que não mudam o roteamento, só o que a resposta pode revelar e quanto custa. */
export interface RoutingOptions {
  /**
   * Nomes que podem aparecer na resposta (`VISIBLE_RESOURCES`). Filas ocultas não são candidatas a
   * quase-acerto nem destino da default exchange: adivinhar o nome de uma fila oculta dá a mesma
   * resposta que um nome inexistente.
   */
  isVisible?: (name: string) => boolean;
  /** Medidor de custo da busca de quase-acertos (testes). */
  meter?: EditMeter;
}

export const MAX_NEAR_MISSES = 5;
/** Só os primeiros caracteres da chave entram na distância de edição (custo limitado por candidato). */
export const NEAR_MISS_KEY_LIMIT = 64;
/** Máximo de candidatos pontuados por simulação (vhosts com milhares de filas ou bindings). */
export const NEAR_MISS_CANDIDATE_LIMIT = 1000;

/** Distância máxima para um nome contar como "quase": 3 edições ou um terço da chave. */
const nearMissThreshold = (key: string): number => Math.max(3, Math.floor(key.length / 3));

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
export function simulateRouting(model: RoutingModel, input: RoutingInput, options: RoutingOptions = {}): RoutingResult {
  const isVisible = options.isVisible ?? (() => true);
  const queueNames = new Set(model.queues.map((q) => q.name));

  if (input.exchange === DEFAULT_EXCHANGE_NAME) {
    // Fila oculta é tratada como inexistente (a default exchange não tem binding para seguir).
    if (queueNames.has(input.routingKey) && isVisible(input.routingKey)) {
      return { queues: [input.routingKey], steps: [{ from: '', to: input.routingKey, toType: 'queue', via: 'default' }], reason: null, nearMisses: [] };
    }
    const candidates = model.queues.filter((q) => isVisible(q.name));
    return { queues: [], steps: [], reason: 'noMatch', nearMisses: closestQueues(candidates, input.routingKey, options.meter) };
  }

  const exchanges = new Map(model.exchanges.map((e) => [e.name, e]));
  const start = exchanges.get(input.exchange);
  if (!start) return { queues: [], steps: [], reason: 'exchangeNotFound', nearMisses: [] };
  // O broker recusa publicação direta em exchange interna.
  if (start.internal) return { queues: [], steps: [], reason: 'internalExchange', nearMisses: [] };
  // Tipos de plugin (x-delayed-message, x-consistent-hash…) têm regras próprias: não dá para simular.
  const startType = exchangeTypeName(start);
  if (!isStandardExchangeType(startType)) return { queues: [], steps: [], reason: 'unsupportedType', nearMisses: [], unsupportedType: startType };

  const bindingsBySource = new Map<string, Binding[]>();
  for (const b of model.bindings) {
    if (b.source === DEFAULT_EXCHANGE_NAME) continue;
    // push em vez de copiar a lista: com milhares de bindings a cópia seria quadrática.
    const list = bindingsBySource.get(b.source);
    if (list) list.push(b);
    else bindingsBySource.set(b.source, [b]);
  }

  const queues = new Set<string>();
  const steps: RoutingStep[] = [];
  const visited = new Set<string>();
  let unsupported: string | null = null;
  const pending = [start.name];
  while (pending.length) {
    const name = pending.shift() as string;
    if (visited.has(name)) continue;
    visited.add(name);
    const exchange = exchanges.get(name);
    if (!exchange) continue;
    const type = exchangeTypeName(exchange);
    if (!isStandardExchangeType(type)) {
      // Exchange de plugin no meio do caminho: não segue (o resultado diria algo que o broker não faz).
      unsupported ??= type;
      continue;
    }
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
  if (unsupported !== null) return { queues: [], steps, reason: 'unsupportedType', nearMisses: [], unsupportedType: unsupported };
  const own = bindingsBySource.get(start.name) ?? [];
  const reason: RoutingFailure = own.length === 0 && !start.alternateExchange ? 'noBindings' : 'noMatch';
  // Só bindings para destinos visíveis entram no ranking (o corte depois do ranking revelaria a existência).
  const candidates = own.filter((b) => isVisible(b.destination));
  return { queues: [], steps, reason, nearMisses: nearMisses(start, candidates, input, options.meter) };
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

function nearMisses(exchange: Exchange, bindings: readonly Binding[], input: RoutingInput, meter?: EditMeter): NearMiss[] {
  if (exchange.type === 'fanout') return [];
  const candidates = bindings.slice(0, NEAR_MISS_CANDIDATE_LIMIT);
  let ranked: { binding: Binding; label: string; distance: number; score: number }[];
  if (exchange.type === 'headers') {
    ranked = candidates.map((b) => {
      const { matched, required } = headersMatch(b.arguments, input.headers);
      return { binding: b, label: headersLabel(b.arguments), distance: required - matched, score: -matched };
    });
  } else {
    const key = input.routingKey.slice(0, NEAR_MISS_KEY_LIMIT);
    const max = nearMissThreshold(key);
    ranked = candidates
      .map((b) => ({ binding: b, distance: levenshteinWithin(b.routingKey.slice(0, NEAR_MISS_KEY_LIMIT), key, max, meter) }))
      .filter(({ distance }) => distance <= max)
      .map(({ binding, distance }) => ({ binding, label: binding.routingKey, distance, score: distance }));
  }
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
function closestQueues(queues: RoutingModel['queues'], routingKey: string, meter?: EditMeter): NearMiss[] {
  const key = routingKey.slice(0, NEAR_MISS_KEY_LIMIT);
  const max = nearMissThreshold(key);
  return queues
    .slice(0, NEAR_MISS_CANDIDATE_LIMIT)
    .map((q) => ({ name: q.name, distance: levenshteinWithin(q.name.slice(0, NEAR_MISS_KEY_LIMIT), key, max, meter) }))
    .filter(({ distance }) => distance <= max)
    .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name))
    .slice(0, MAX_NEAR_MISSES)
    .map(({ name, distance }) => ({ source: '', destination: name, destinationType: 'queue', bindingKey: name, distance }));
}
