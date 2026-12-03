import { describe, expect, it } from 'vitest';
import type { Queue } from './queue';
import { findImportConflicts, isExportableQueue, toQueueSpec, type ImportContext, type TopologySnapshot } from './snapshot';

const queue = (extra: Partial<Queue>): Queue =>
  ({ name: 'q', type: 'classic', durable: true, autoDelete: false, exclusive: false, arguments: {}, policy: null, deadLetterExchange: null, deadLetterRoutingKey: null, ...extra }) as Queue;

describe('toQueueSpec', () => {
  it('lê os x-arguments', () => {
    const spec = toQueueSpec(
      queue({
        type: 'quorum',
        arguments: { 'x-queue-type': 'quorum', 'x-message-ttl': 500, 'x-max-length': 10, 'x-overflow': 'reject-publish', 'x-delivery-limit': 3, 'x-single-active-consumer': true },
      }),
    );
    expect(spec).toMatchObject({ type: 'quorum', messageTtl: 500, maxLength: 10, overflow: 'reject-publish', deliveryLimit: 3, singleActiveConsumer: true, deadLetter: null });
  });

  it('DLX: dos argumentos ou da policy deste app; policies de terceiros ficam de fora', () => {
    expect(toQueueSpec(queue({ arguments: { 'x-dead-letter-exchange': 'dlx', 'x-dead-letter-routing-key': 'rk' } })).deadLetter).toEqual({ exchange: 'dlx', routingKey: 'rk' });
    expect(toQueueSpec(queue({ policy: 'demo-dlx.q', deadLetterExchange: 'q.dlx' })).deadLetter).toEqual({ exchange: 'q.dlx', routingKey: null });
    expect(toQueueSpec(queue({ policy: 'ops-ha', deadLetterExchange: 'ops.dlx', messageTtl: 100 }))).toMatchObject({ deadLetter: null, messageTtl: null });
  });

  it('não exporta filas exclusivas nem geradas pelo broker', () => {
    expect(isExportableQueue(queue({ exclusive: true }))).toBe(false);
    expect(isExportableQueue(queue({ name: 'amq.gen-abc' }))).toBe(false);
    expect(isExportableQueue(queue({}))).toBe(true);
  });
});

const snapshot = (extra: Partial<TopologySnapshot>): TopologySnapshot => ({
  format: 'rabbitmq-flow',
  version: 1,
  exportedAt: '',
  vhost: '/',
  exchanges: [],
  queues: [],
  bindings: [],
  producers: [],
  consumers: [],
  layout: { exchanges: {}, queues: {}, producers: {}, consumers: {} },
  ...extra,
});
const exchange = (name: string, alternateExchange: string | null = null) => ({ name, type: 'direct' as const, durable: true, autoDelete: false, internal: false, alternateExchange });
const queueSpec = (name: string, dlx: string | null = null) => ({ ...toQueueSpec(queue({ name })), deadLetter: dlx ? { exchange: dlx, routingKey: null } : null });
const bind = (source: string, destination: string) => ({ source, destination, destinationType: 'queue' as const, routingKey: '', arguments: {} });

const context = (extra: Partial<ImportContext> = {}): ImportContext => ({
  existing: { exchanges: new Set(['amq.direct', 'legacy.ex']), queues: new Set(['legacy.q', 'mine.q']) },
  isProtected: (name) => name.startsWith('prod.'),
  canModify: (_, name) => name === 'mine.q',
  ...extra,
});

describe('findImportConflicts', () => {
  it('snapshot coerente sem nomes existentes não tem conflito', () => {
    const s = snapshot({
      exchanges: [exchange('orders', 'unrouted'), exchange('unrouted')],
      queues: [queueSpec('orders', 'orders')],
      bindings: [bind('orders', 'orders'), bind('orders', 'mine.q')],
      producers: [{ name: 'p', target: { type: 'exchange', name: 'orders' } } as TopologySnapshot['producers'][number]],
      consumers: [{ name: 'c', queue: 'mine.q' } as TopologySnapshot['consumers'][number]],
    });
    expect(findImportConflicts(s, context())).toEqual([]);
  });

  it('nomes existentes, de sistema, protegidos ou duplicados', () => {
    const s = snapshot({ exchanges: [exchange('amq.direct'), exchange('legacy.ex'), exchange('prod.x')], queues: [queueSpec('a'), queueSpec('a'), queueSpec('mine.q')] });
    expect(findImportConflicts(s, context()).map((c) => `${c.reason} ${c.resource}`)).toEqual([
      'system exchange:amq.direct',
      'exists exchange:legacy.ex',
      'protected exchange:prod.x',
      'duplicate queue:a',
      'exists queue:mine.q',
    ]);
  });

  it('referências ausentes ou a recursos externos que não podem ser alterados', () => {
    const s = snapshot({
      exchanges: [exchange('x', 'legacy.ex')],
      queues: [queueSpec('q', 'legacy.ex')],
      bindings: [bind('x', 'nowhere'), bind('legacy.ex', 'q')],
      producers: [{ name: 'p', target: { type: 'queue', name: 'legacy.q' } } as TopologySnapshot['producers'][number]],
      consumers: [{ name: 'c', queue: 'ghost' } as TopologySnapshot['consumers'][number]],
    });
    expect(findImportConflicts(s, context()).map((c) => `${c.reason} ${c.resource}`)).toEqual([
      'forbidden exchange:x→legacy.ex',
      'forbidden queue:q→legacy.ex',
      'missing binding:x→nowhere',
      'forbidden binding:legacy.ex→q',
      'forbidden producer:p',
      'missing consumer:c',
    ]);
  });
});
