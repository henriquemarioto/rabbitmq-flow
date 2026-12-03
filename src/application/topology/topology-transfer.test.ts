import { describe, expect, it } from 'vitest';
import type { TopologySnapshot } from '@/domain/broker';
import type { Position } from '@/domain/layout';
import { isAppError } from '@/domain/shared/errors';
import type { Topology } from '@/shared/contracts';
import { FakeBrokerAdmin } from '@/test/fake-broker-admin';
import { MemoryEventLog, topologyDefaults } from '@/test/fakes';
import { InMemoryManagedRegistry } from '@/test/in-memory-repository';
import { AccessGuard } from '../access/access-guard';
import { BindingService } from '../broker/binding-service';
import { ExchangeService } from '../broker/exchange-service';
import { QueueService } from '../broker/queue-service';
import type { LayoutService } from '../layout/layout-service';
import type { ConsumerService } from '../simulation/consumer-service';
import type { ProducerService } from '../simulation/producer-service';
import type { GetTopology } from './get-topology';
import { TopologyTransfer } from './topology-transfer';

const queueOf = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  type: 'classic',
  state: 'running',
  durable: true,
  autoDelete: false,
  exclusive: false,
  arguments: { 'x-queue-type': 'classic', ...extra },
  policy: null,
  deadLetterExchange: null,
  deadLetterRoutingKey: null,
  messageTtl: null,
  maxLength: null,
  ready: 0,
  unacked: 0,
  messages: 0,
  consumers: 0,
  ratePublish: 0,
  rateDeliver: 0,
  rateAck: 0,
  rateRedeliver: 0,
});

/** Topologia de origem: exchange → fila com DLX, um producer e um consumer, com posições. */
const source = {
  ...topologyDefaults,
  connected: true,
  overview: null,
  exchanges: [{ name: 'orders', type: 'topic', durable: true, autoDelete: false, internal: false, alternateExchange: null, rateIn: 0, rateOut: 0 }],
  queues: [queueOf('orders.created', { 'x-dead-letter-exchange': 'orders', 'x-max-length': 50 }), { ...queueOf('amq.gen-x'), exclusive: true }],
  bindings: [{ source: 'orders', destination: 'orders.created', destinationType: 'queue', routingKey: 'order.*', arguments: {}, propertiesKey: 'k' }],
  producers: [{ id: 'p1', name: 'checkout', target: { type: 'exchange', name: 'orders' }, routingKey: 'order.new', payload: '{}', headers: {}, persistent: true, priority: null, expiration: null, rate: 2, published: 9, autoStart: true, running: true }],
  consumers: [{ id: 'c1', name: 'worker', queue: 'orders.created', prefetch: 5, processingMs: 100, autoAck: false, failRate: 0, failAction: 'requeue', active: true }],
  layout: { 'exchange:orders': { x: 1, y: 2 }, 'queue:orders.created': { x: 3, y: 4 }, 'producer:p1': { x: 5, y: 6 }, 'consumer:c1': { x: 7, y: 8 } },
} as unknown as Topology;

function setup(initial: ConstructorParameters<typeof FakeBrokerAdmin>[0] = {}) {
  const admin = new FakeBrokerAdmin(initial);
  const guard = new AccessGuard({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: ['prod.*'] }, new InMemoryManagedRegistry(), admin, {
    now: () => new Date(0),
  });
  const events = new MemoryEventLog();
  const exchanges = new ExchangeService(admin, guard, events);
  const bindings = new BindingService(admin, guard, events);
  const queues = new QueueService(admin, guard, exchanges, bindings, events);
  const placed: Record<string, Position> = {};
  const created = { producers: [] as unknown[], consumers: [] as unknown[] };
  let n = 0;
  const transfer = new TopologyTransfer({
    topology: { execute: async () => source } as unknown as GetTopology,
    admin,
    guard,
    exchanges,
    queues,
    bindings,
    producers: { create: (s: unknown) => (created.producers.push(s), { id: `np${++n}` }) } as unknown as ProducerService,
    consumers: { create: (s: unknown) => (created.consumers.push(s), { id: `nc${++n}` }) } as unknown as ConsumerService,
    layout: { place: (kind: string, key: string, at: Position) => (placed[`${kind}:${key}`] = at) } as unknown as LayoutService,
    vhost: 'prod/eu',
    now: () => new Date('2026-12-03T10:00:00Z'),
  });
  return { admin, transfer, placed, created };
}

describe('TopologyTransfer', () => {
  it('exporta specs sem estado (taxas, contadores, ids) e posições por nome', async () => {
    const snapshot = await setup().transfer.export({ search: [], managedOnly: false });
    expect(snapshot).toMatchObject({ format: 'rabbitmq-flow', version: 1, vhost: 'prod/eu', exportedAt: '2026-12-03T10:00:00.000Z' });
    expect(snapshot.exchanges).toEqual([{ name: 'orders', type: 'topic', durable: true, autoDelete: false, internal: false, alternateExchange: null }]);
    expect(snapshot.queues.map((q) => q.name)).toEqual(['orders.created']);
    expect(snapshot.queues[0]).toMatchObject({ maxLength: 50, deadLetter: { exchange: 'orders', routingKey: null } });
    expect(snapshot.bindings[0]).not.toHaveProperty('propertiesKey');
    expect(snapshot.producers[0]).not.toHaveProperty('published');
    expect(snapshot.producers[0]).not.toHaveProperty('id');
    expect(snapshot.layout).toEqual({
      exchanges: { orders: { x: 1, y: 2 } },
      queues: { 'orders.created': { x: 3, y: 4 } },
      producers: { checkout: { x: 5, y: 6 } },
      consumers: { worker: { x: 7, y: 8 } },
    });
  });

  it('ida e volta: o que foi exportado é recriado num broker vazio, com posições nos novos ids', async () => {
    const snapshot = await setup().transfer.export({ search: [], managedOnly: false });
    const target = setup();
    const result = await target.transfer.import(JSON.parse(JSON.stringify(snapshot)) as TopologySnapshot);
    expect(result).toEqual({ exchanges: 1, queues: 1, bindings: 1, producers: 1, consumers: 1 });
    expect([...target.admin.existing.exchange]).toEqual(['orders']);
    expect([...target.admin.existing.queue]).toEqual(['orders.created']);
    expect(target.placed).toEqual({
      'exchange:orders': { x: 1, y: 2 },
      'queue:orders.created': { x: 3, y: 4 },
      'producer:np1': { x: 5, y: 6 },
      'consumer:nc2': { x: 7, y: 8 },
    });
  });

  it('qualquer conflito aborta antes de criar algo', async () => {
    const snapshot = await setup().transfer.export({ search: [], managedOnly: false });
    const target = setup({ queue: ['orders.created'] });
    const error = await target.transfer.import(snapshot).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe('PRECONDITION');
    expect([...target.admin.existing.exchange]).toEqual([]);
    expect(target.created.producers).toEqual([]);
    expect(target.placed).toEqual({});
  });
});
