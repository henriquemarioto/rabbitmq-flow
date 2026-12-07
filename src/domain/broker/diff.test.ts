import { describe, expect, it } from 'vitest';
import type { Definitions } from './definitions';
import { diffDefinitions, isEmptyDiff } from './diff';

const empty: Definitions = { rabbit_version: '4', rabbitmq_version: '4', exchanges: [], queues: [], bindings: [], policies: [] };
const exchange = (name: string, args: Record<string, unknown> = {}, type = 'direct') => ({ name, vhost: '/', type, durable: true, auto_delete: false, internal: false, arguments: args });
const queue = (name: string, args: Record<string, unknown> = {}) => ({ name, vhost: '/', durable: true, auto_delete: false, arguments: args });
const binding = (source: string, destination: string, routing_key = '', args: Record<string, unknown> = {}) => ({
  source,
  vhost: '/',
  destination,
  destination_type: 'queue' as const,
  routing_key,
  arguments: args,
});
const policy = (name: string, definition: Record<string, unknown>, priority = 0) => ({ vhost: '/', name, pattern: '.*', 'apply-to': 'queues', definition, priority });

describe('diffDefinitions', () => {
  it('ausentes, extras e diferentes em cada tipo de recurso', () => {
    const left: Definitions = {
      ...empty,
      exchanges: [exchange('a'), exchange('both', {}, 'topic')],
      queues: [queue('q1', { 'x-max-length': 10 }), queue('only-left')],
      policies: [policy('p', { 'max-length': 1 })],
    };
    const right: Definitions = {
      ...empty,
      exchanges: [exchange('both', {}, 'fanout'), exchange('b')],
      queues: [queue('q1', { 'x-max-length': 20 })],
      policies: [policy('p', { 'max-length': 1 }, 3), policy('p2', {})],
    };
    const diff = diffDefinitions(left, right);
    expect(diff.exchanges.missing).toEqual(['a']);
    expect(diff.exchanges.extra).toEqual(['b']);
    expect(diff.exchanges.different).toEqual([{ name: 'both', fields: [{ field: 'type', left: 'topic', right: 'fanout' }] }]);
    expect(diff.queues.missing).toEqual(['only-left']);
    expect(diff.queues.different[0]?.fields).toEqual([{ field: 'arguments', left: { 'x-max-length': 10 }, right: { 'x-max-length': 20 } }]);
    expect(diff.policies.extra).toEqual(['p2']);
    expect(diff.policies.different[0]?.fields.map((f) => f.field)).toEqual(['priority']);
    expect(isEmptyDiff(diff)).toBe(false);
  });

  it('argumentos iguais com chaves em outra ordem não são diferença', () => {
    const left = { ...empty, queues: [queue('q', { a: 1, b: { c: 2, d: 3 } })], bindings: [binding('e', 'q', 'k', { x: 1, y: 2 })] };
    const right = { ...empty, queues: [queue('q', { b: { d: 3, c: 2 }, a: 1 })], bindings: [binding('e', 'q', 'k', { y: 2, x: 1 })] };
    expect(isEmptyDiff(diffDefinitions(left, right))).toBe(true);
  });

  it('bindings: identidade inclui routing key e argumentos (só ausentes/extras, nunca "diferentes")', () => {
    const left = { ...empty, bindings: [binding('e', 'q', 'k1')] };
    const right = { ...empty, bindings: [binding('e', 'q', 'k2', { n: 1 })] };
    const diff = diffDefinitions(left, right);
    expect(diff.bindings.missing).toEqual(['e → queue:q (k1)']);
    expect(diff.bindings.extra).toEqual(['e → queue:q (k2) {"n":1}']);
    expect(diff.bindings.different).toEqual([]);
  });

  it('corta as listas no limite e mantém os totais', () => {
    const left = { ...empty, queues: Array.from({ length: 5 }, (_, i) => queue(`q${i}`)) };
    const diff = diffDefinitions(left, empty, 2);
    expect(diff.queues.missing).toEqual(['q0', 'q1']);
    expect(diff.queues.counts).toEqual({ missing: 5, extra: 0, different: 0 });
  });
});
