import { describe, expect, it } from 'vitest';
import { levenshteinWithin, type EditMeter } from '../shared/strings';
import type { Binding } from './binding';
import type { Exchange, ExchangeType } from './exchange';
import { NEAR_MISS_CANDIDATE_LIMIT, NEAR_MISS_KEY_LIMIT, simulateRouting, topicMatches, type RoutingModel } from './routing';

const exchange = (name: string, type: ExchangeType, extra: Partial<Exchange> = {}): Exchange => ({
  name,
  type,
  durable: true,
  autoDelete: false,
  internal: false,
  alternateExchange: null,
  arguments: {},
  rateIn: 0,
  rateOut: 0,
  ...extra,
});

let seq = 0;
const bind = (source: string, destination: string, routingKey = '', args: Record<string, unknown> = {}, destinationType: 'queue' | 'exchange' = 'queue'): Binding => ({
  source,
  destination,
  destinationType,
  routingKey,
  arguments: args,
  propertiesKey: `pk${seq++}`,
});

const model = (exchanges: Exchange[], queues: string[], bindings: Binding[]): RoutingModel => ({
  exchanges,
  queues: queues.map((name) => ({ name })),
  bindings,
});

const route = (m: RoutingModel, exchangeName: string, routingKey = '', headers: Record<string, string | number | boolean> = {}) =>
  simulateRouting(m, { exchange: exchangeName, routingKey, headers });

describe('simulateRouting', () => {
  it('default exchange entrega na fila de mesmo nome', () => {
    const m = model([], ['orders', 'payments'], []);
    expect(route(m, '', 'orders')).toMatchObject({ queues: ['orders'], reason: null, steps: [{ from: '', to: 'orders', via: 'default' }] });
  });

  it('default exchange sem a fila: noMatch com as filas mais parecidas', () => {
    const result = route(model([], ['orders', 'payments'], []), '', 'order');
    expect(result.queues).toEqual([]);
    expect(result.reason).toBe('noMatch');
    expect(result.nearMisses[0]).toMatchObject({ destination: 'orders', distance: 1 });
  });

  it('exchange inexistente', () => {
    expect(route(model([], [], []), 'nope').reason).toBe('exchangeNotFound');
  });

  it('exchange interna não aceita publicação direta', () => {
    const m = model([exchange('int', 'fanout', { internal: true })], ['q'], [bind('int', 'q')]);
    expect(route(m, 'int')).toMatchObject({ queues: [], reason: 'internalExchange' });
  });

  it('direct casa por igualdade', () => {
    const m = model([exchange('d', 'direct')], ['a', 'b'], [bind('d', 'a', 'red'), bind('d', 'b', 'blue')]);
    expect(route(m, 'd', 'red').queues).toEqual(['a']);
    expect(route(m, 'd', 'green').reason).toBe('noMatch');
  });

  it('fanout entrega em todos os bindings', () => {
    const m = model([exchange('f', 'fanout')], ['a', 'b'], [bind('f', 'a', 'x'), bind('f', 'b')]);
    expect(route(m, 'f', 'whatever').queues.sort()).toEqual(['a', 'b']);
  });

  it('exchange sem bindings: noBindings', () => {
    expect(route(model([exchange('d', 'direct')], [], []), 'd', 'x').reason).toBe('noBindings');
  });

  it('filas repetidas aparecem uma vez', () => {
    const m = model([exchange('d', 'direct')], ['a'], [bind('d', 'a', 'k'), bind('d', 'a', 'k', { x: 1 })]);
    expect(route(m, 'd', 'k').queues).toEqual(['a']);
  });
});

describe('topicMatches', () => {
  it.each([
    ['a.*.c', 'a.b.c', true],
    ['a.*.c', 'a.b.b.c', false],
    ['#', 'a.b.c', true],
    ['#', '', true],
    ['a.#', 'a', true],
    ['a.#', 'a.b.c', true],
    ['a.#', 'b.a', false],
    ['#.c', 'a.b.c', true],
    ['#.c', 'c', true],
    ['#.c', 'c.d', false],
    ['*', '', false],
    ['*', 'a', true],
    ['', '', true],
    ['a.#.c', 'a.c', true],
    ['a.#.c', 'a.x.y.c', true],
    ['*.#', '', false],
  ])('%s casa %s: %s', (pattern, key, expected) => {
    expect(topicMatches(pattern, key)).toBe(expected);
  });

  it('topic via simulateRouting', () => {
    const m = model([exchange('t', 'topic')], ['eu', 'all'], [bind('t', 'eu', 'orders.eu.*'), bind('t', 'all', 'orders.#')]);
    expect(route(m, 't', 'orders.eu.created').queues.sort()).toEqual(['all', 'eu']);
    expect(route(m, 't', 'orders').queues).toEqual(['all']);
  });
});

describe('headers', () => {
  const h = exchange('h', 'headers');

  it('x-match all exige todos os pares', () => {
    const m = model([h], ['pdf'], [bind('h', 'pdf', '', { 'x-match': 'all', format: 'pdf', area: 'fin' })]);
    expect(route(m, 'h', '', { format: 'pdf', area: 'fin' }).queues).toEqual(['pdf']);
    expect(route(m, 'h', '', { format: 'pdf' }).queues).toEqual([]);
  });

  it('x-match any basta um par', () => {
    const m = model([h], ['q'], [bind('h', 'q', '', { 'x-match': 'any', format: 'csv', area: 'fin' })]);
    expect(route(m, 'h', '', { area: 'fin' }).queues).toEqual(['q']);
    expect(route(m, 'h', '', { area: 'hr' }).queues).toEqual([]);
  });

  it('chaves x- são ignoradas, exceto nas variantes -with-x', () => {
    const plain = model([h], ['q'], [bind('h', 'q', '', { 'x-match': 'all', 'x-tenant': 'a', format: 'pdf' })]);
    expect(route(plain, 'h', '', { format: 'pdf' }).queues).toEqual(['q']);
    const withX = model([h], ['q'], [bind('h', 'q', '', { 'x-match': 'all-with-x', 'x-tenant': 'a', format: 'pdf' })]);
    expect(route(withX, 'h', '', { format: 'pdf' }).queues).toEqual([]);
    expect(route(withX, 'h', '', { format: 'pdf', 'x-tenant': 'a' }).queues).toEqual(['q']);
    const anyWithX = model([h], ['q'], [bind('h', 'q', '', { 'x-match': 'any-with-x', 'x-tenant': 'a' })]);
    expect(route(anyWithX, 'h', '', { 'x-tenant': 'a' }).queues).toEqual(['q']);
  });

  it('valor numérico do binding é comparado como texto', () => {
    const m = model([h], ['q'], [bind('h', 'q', '', { 'x-match': 'all', version: 2 })]);
    expect(route(m, 'h', '', { version: '2' }).queues).toEqual(['q']);
    expect(route(m, 'h', '', { version: 2 }).queues).toEqual(['q']);
  });

  it('quase-acertos de headers: mais pares casados primeiro', () => {
    const m = model(
      [h],
      ['a', 'b'],
      [bind('h', 'a', '', { 'x-match': 'all', format: 'pdf', area: 'fin' }), bind('h', 'b', '', { 'x-match': 'all', format: 'csv', area: 'hr' })],
    );
    const result = route(m, 'h', '', { format: 'pdf', area: 'ops' });
    expect(result.reason).toBe('noMatch');
    expect(result.nearMisses.map((n) => n.destination)).toEqual(['a', 'b']);
    expect(result.nearMisses[0]?.distance).toBe(1);
  });
});

describe('exchange para exchange e alternate exchange', () => {
  it('segue bindings entre exchanges', () => {
    const m = model(
      [exchange('in', 'fanout'), exchange('mid', 'direct')],
      ['q'],
      [bind('in', 'mid', '', {}, 'exchange'), bind('mid', 'q', 'k')],
    );
    const result = route(m, 'in', 'k');
    expect(result.queues).toEqual(['q']);
    expect(result.steps.map((s) => `${s.from}>${s.to}`)).toEqual(['in>mid', 'mid>q']);
  });

  it('ciclo entre exchanges não trava', () => {
    const m = model(
      [exchange('a', 'fanout'), exchange('b', 'fanout')],
      ['q'],
      [bind('a', 'b', '', {}, 'exchange'), bind('b', 'a', '', {}, 'exchange'), bind('b', 'q')],
    );
    expect(route(m, 'a').queues).toEqual(['q']);
  });

  it('alternate exchange só quando nenhum binding casa', () => {
    const m = model(
      [exchange('main', 'direct', { alternateExchange: 'ae' }), exchange('ae', 'fanout')],
      ['ok', 'unrouted'],
      [bind('main', 'ok', 'k'), bind('ae', 'unrouted')],
    );
    expect(route(m, 'main', 'k').queues).toEqual(['ok']);
    const missed = route(m, 'main', 'other');
    expect(missed.queues).toEqual(['unrouted']);
    expect(missed.steps[0]).toMatchObject({ from: 'main', to: 'ae', via: 'alternate' });
  });

  it('cadeia de alternate exchanges', () => {
    const m = model(
      [exchange('a', 'direct', { alternateExchange: 'b' }), exchange('b', 'direct', { alternateExchange: 'c' }), exchange('c', 'fanout')],
      ['last'],
      [bind('c', 'last')],
    );
    expect(route(m, 'a', 'x').queues).toEqual(['last']);
  });

  it('exchange só com alternate exchange e sem destino: noMatch', () => {
    const m = model([exchange('a', 'direct', { alternateExchange: 'b' }), exchange('b', 'direct')], [], []);
    expect(route(m, 'a', 'x').reason).toBe('noMatch');
  });
});

describe('quase-acertos', () => {
  it('ordena binding keys pela distância de edição e descarta as distantes', () => {
    const m = model(
      [exchange('d', 'direct')],
      ['a', 'b', 'c'],
      [bind('d', 'a', 'order.created'), bind('d', 'b', 'order.create'), bind('d', 'c', 'payment')],
    );
    const result = route(m, 'd', 'order.creat');
    expect(result.nearMisses.map((n) => n.bindingKey)).toEqual(['order.create', 'order.created']);
    expect(result.nearMisses[0]?.distance).toBe(1);
  });

  it('custo limitado com milhares de filas de nome longo (default exchange)', () => {
    const queues = Array.from({ length: 20_000 }, (_, i) => `${'q'.repeat(200)}-${i}`);
    const meter: EditMeter = { cells: 0 };
    const key = 'x'.repeat(5000);
    const result = simulateRouting(model([], queues, []), { exchange: '', routingKey: key, headers: {} }, { meter });
    expect(result.reason).toBe('noMatch');
    // Faixa diagonal (2·limiar + 1) × chave cortada × candidatos limitados.
    const threshold = Math.floor(NEAR_MISS_KEY_LIMIT / 3);
    expect(meter.cells).toBeLessThanOrEqual(NEAR_MISS_CANDIDATE_LIMIT * NEAR_MISS_KEY_LIMIT * (2 * threshold + 1));
  });

  it('custo limitado com milhares de bindings (direct)', () => {
    const bindings = Array.from({ length: 20_000 }, (_, i) => bind('d', 'q', `${'k'.repeat(300)}.${i}`));
    const meter: EditMeter = { cells: 0 };
    simulateRouting(model([exchange('d', 'direct')], ['q'], bindings), { exchange: 'd', routingKey: 'k'.repeat(300), headers: {} }, { meter });
    const threshold = Math.floor(NEAR_MISS_KEY_LIMIT / 3);
    expect(meter.cells).toBeLessThanOrEqual(NEAR_MISS_CANDIDATE_LIMIT * NEAR_MISS_KEY_LIMIT * (2 * threshold + 1));
  });

  it('nomes fora de isVisible não concorrem nem respondem pela default exchange', () => {
    const m = model([exchange('d', 'direct')], ['app.orders', 'secret.orders'], [bind('d', 'secret.orders', 'orders.x'), bind('d', 'app.orders', 'zzz')]);
    const isVisible = (name: string) => name.startsWith('app.');
    const hidden = simulateRouting(m, { exchange: '', routingKey: 'secret.orders', headers: {} }, { isVisible });
    const missing = simulateRouting(m, { exchange: '', routingKey: 'secret.ordars', headers: {} }, { isVisible });
    expect(hidden).toEqual({ ...missing });
    expect(hidden.queues).toEqual([]);
    const direct = simulateRouting(m, { exchange: 'd', routingKey: 'orders.y', headers: {} }, { isVisible });
    expect(direct.nearMisses).toEqual([]);
  });

  it('no máximo 5', () => {
    const bindings = Array.from({ length: 8 }, (_, i) => bind('d', 'q', `k${i}`));
    expect(route(model([exchange('d', 'direct')], ['q'], bindings), 'd', 'x').nearMisses).toHaveLength(5);
  });
});

describe('levenshteinWithin', () => {
  it.each([
    ['', '', 0],
    ['abc', '', 3],
    ['kitten', 'sitting', 3],
    ['flaw', 'lawn', 2],
  ])('%s → %s = %i', (a, b, d) => {
    expect(levenshteinWithin(a, b, 10)).toBe(d);
  });

  it('acima do limite devolve limite + 1', () => {
    expect(levenshteinWithin('kitten', 'sitting', 2)).toBe(3);
    expect(levenshteinWithin('a', 'abcdefgh', 3)).toBe(4);
    expect(levenshteinWithin('abcdef', 'uvwxyz', 2)).toBe(3);
  });
});

describe('tipos de exchange de plugin', () => {
  it('exchange de plugin: unsupportedType com o tipo original', () => {
    const m = model([exchange('delayed', 'direct', { brokerType: 'x-delayed-message' })], ['q'], [bind('delayed', 'q', 'k')]);
    expect(route(m, 'delayed', 'k')).toMatchObject({ queues: [], reason: 'unsupportedType', unsupportedType: 'x-delayed-message' });
  });

  it('exchange de plugin no meio do caminho não é seguida', () => {
    const m = model(
      [exchange('in', 'fanout'), exchange('hash', 'direct', { brokerType: 'x-consistent-hash' })],
      ['q'],
      [bind('in', 'hash', '', {}, 'exchange'), bind('hash', 'q', 'k')],
    );
    expect(route(m, 'in', 'k')).toMatchObject({ queues: [], reason: 'unsupportedType', unsupportedType: 'x-consistent-hash' });
  });
});
