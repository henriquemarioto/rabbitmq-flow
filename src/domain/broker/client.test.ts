import { describe, expect, it } from 'vitest';
import { buildClientApps, type ClientActivity } from './client';

const activity: ClientActivity = {
  connections: [
    { name: '10.0.0.1:5000 -> broker', displayName: 'billing-api', product: 'RabbitMQ', host: '10.0.0.1', user: 'billing' },
    { name: '10.0.0.2:5001 -> broker', displayName: 'billing-api', product: 'RabbitMQ', host: '10.0.0.2', user: 'billing' },
    { name: '10.0.0.3:6000 -> broker', displayName: null, product: 'pika', host: '10.0.0.3', user: 'etl' },
    { name: '127.0.0.1:7000 -> broker', displayName: 'rabbitmq-flow', product: 'amqplib', host: '127.0.0.1', user: 'guest' },
  ],
  channels: [
    { connection: '10.0.0.1:5000 -> broker', publishRate: 2.5 },
    { connection: '10.0.0.2:5001 -> broker', publishRate: 1.25 },
    { connection: '127.0.0.1:7000 -> broker', publishRate: 99 },
  ],
  consumers: [
    { connection: '10.0.0.1:5000 -> broker', queue: 'invoices', prefetch: 10, ackRequired: true },
    { connection: '10.0.0.2:5001 -> broker', queue: 'invoices', prefetch: 20, ackRequired: false },
    { connection: '10.0.0.3:6000 -> broker', queue: 'audit', prefetch: 0, ackRequired: false },
    { connection: '127.0.0.1:7000 -> broker', queue: 'orders', prefetch: 1, ackRequired: true },
    { connection: 'unknown', queue: 'x', prefetch: 1, ackRequired: true },
  ],
};

describe('buildClientApps', () => {
  const apps = buildClientApps(activity, 'rabbitmq-flow');

  it('agrupa conexões pelo nome dado pela aplicação, ou produto + host', () => {
    expect(apps.map((a) => [a.id, a.name, a.connections])).toEqual([
      ['name:billing-api', 'billing-api', 2],
      ['host:pika@10.0.0.3', 'pika @ 10.0.0.3', 1],
    ]);
    expect(apps[0]!.hosts).toEqual(['10.0.0.1', '10.0.0.2']);
  });

  it('exclui a conexão do próprio dashboard', () => {
    expect(apps.some((a) => a.name === 'rabbitmq-flow')).toBe(false);
    expect(apps.flatMap((a) => a.consumes.map((c) => c.queue))).not.toContain('orders');
  });

  it('soma publicação e consolida o consumo por fila', () => {
    expect(apps[0]!.publishRate).toBe(3.8);
    expect(apps[0]!.consumes).toEqual([{ queue: 'invoices', consumers: 2, prefetch: 20, manualAck: true }]);
    expect(apps[1]!.consumes).toEqual([{ queue: 'audit', consumers: 1, prefetch: 0, manualAck: false }]);
  });
});
