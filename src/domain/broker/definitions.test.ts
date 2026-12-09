import { describe, expect, it } from 'vitest';
import { bindingOf, exchangeOf, policyOf, queueOf } from '@/test/broker-builders';
import { bindingKey, stableStringify, toDefinitions } from './definitions';

const input = {
  version: '4.1.0',
  vhost: 'orders',
  exchanges: [exchangeOf('orders.in', { type: 'topic', arguments: { 'alternate-exchange': 'orders.ae' } }), exchangeOf('amq.topic', { type: 'topic' })],
  queues: [
    queueOf('orders.q', { arguments: { 'x-queue-type': 'quorum', 'x-max-length': 10 } }),
    queueOf('reply', { exclusive: true }),
    queueOf('amq.gen-abc'),
  ],
  bindings: [
    bindingOf('orders.in', 'orders.q', { routingKey: 'orders.#', arguments: { 'x-match': 'all', n: 1 } }),
    bindingOf('', 'orders.q', { routingKey: 'orders.q' }),
    bindingOf('amq.topic', 'reply'),
  ],
  policies: [policyOf('dlx', { pattern: '^orders', definition: { 'dead-letter-exchange': 'orders.dlx' }, priority: 5 })],
};

describe('toDefinitions', () => {
  it('usa os nomes de campo do definitions.json do RabbitMQ', () => {
    const d = toDefinitions(input);
    expect(d.rabbit_version).toBe('4.1.0');
    expect(d.exchanges).toEqual([
      { name: 'orders.in', vhost: 'orders', type: 'topic', durable: true, auto_delete: false, internal: false, arguments: { 'alternate-exchange': 'orders.ae' } },
    ]);
    expect(d.queues).toEqual([{ name: 'orders.q', vhost: 'orders', durable: true, auto_delete: false, arguments: { 'x-queue-type': 'quorum', 'x-max-length': 10 } }]);
    expect(d.bindings).toEqual([
      { source: 'orders.in', vhost: 'orders', destination: 'orders.q', destination_type: 'queue', routing_key: 'orders.#', arguments: { 'x-match': 'all', n: 1 } },
    ]);
    expect(d.policies).toEqual([{ vhost: 'orders', name: 'dlx', pattern: '^orders', 'apply-to': 'queues', definition: { 'dead-letter-exchange': 'orders.dlx' }, priority: 5 }]);
  });

  it('exporta o tipo original de exchanges de plugin', () => {
    const d = toDefinitions({ ...input, exchanges: [exchangeOf('delayed', { type: 'direct', brokerType: 'x-delayed-message' })] });
    expect(d.exchanges[0]?.type).toBe('x-delayed-message');
  });

  it('exclui exchanges do sistema, filas exclusivas ou com nome gerado e bindings da exchange default', () => {
    const d = toDefinitions(input);
    expect(d.exchanges.map((e) => e.name)).toEqual(['orders.in']);
    expect(d.queues.map((q) => q.name)).toEqual(['orders.q']);
    // O binding de amq.topic para a fila exclusiva também sai (a fila não está no arquivo).
    expect(d.bindings).toHaveLength(1);
  });

  it('copia os argumentos (o arquivo não compartilha objetos com o domínio)', () => {
    const d = toDefinitions(input);
    expect(d.queues[0]?.arguments).not.toBe(input.queues[0]?.arguments);
  });
});

describe('stableStringify / bindingKey', () => {
  it('não depende da ordem das chaves', () => {
    expect(stableStringify({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } })).toBe(stableStringify({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }));
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: '1' }));
  });

  it('identifica o binding pelas pontas, routing key e argumentos', () => {
    const base = { source: 'e', destination_type: 'queue' as const, destination: 'q', routing_key: 'k', arguments: { a: 1, b: 2 } };
    expect(bindingKey(base)).toBe(bindingKey({ ...base, arguments: { b: 2, a: 1 } }));
    expect(bindingKey(base)).not.toBe(bindingKey({ ...base, routing_key: 'k2' }));
    expect(bindingKey(base)).not.toBe(bindingKey({ ...base, destination_type: 'exchange' }));
  });
});
