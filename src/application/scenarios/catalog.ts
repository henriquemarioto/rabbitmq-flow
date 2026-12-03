import { msg, type Message } from '@/i18n';
import type { ScenarioBuilder } from './scenario-builder';

export interface Scenario {
  key: string;
  title: Message;
  description: Message;
  /** Monta o cenário. Posições são linhas da grade (ver `ROW_HEIGHT` em domain/layout/grid). */
  build(builder: ScenarioBuilder): Promise<void>;
}

/** Cenários prontos que demonstram padrões clássicos do RabbitMQ. */
export const SCENARIOS: readonly Scenario[] = [
  {
    key: 'work-queue',
    title: msg('scenario.workQueue.title'),
    description: msg('scenario.workQueue.description'),
    async build(b) {
      await b.queue({ name: 'tasks' }, 0.5);
      b.producer({ name: 'task-generator', target: { type: 'queue', name: 'tasks' }, rate: 3, payload: '{"task": {{n}}}' }, 0.5);
      b.consumer({ name: 'worker-1', queue: 'tasks', processingMs: 800 }, 0);
      b.consumer({ name: 'worker-2', queue: 'tasks', processingMs: 1500 }, 1);
    },
  },
  {
    key: 'fanout',
    title: msg('scenario.fanout.title'),
    description: msg('scenario.fanout.description'),
    async build(b) {
      await b.exchange({ name: 'notifications', type: 'fanout' }, 1);
      b.producer({ name: 'app', target: { type: 'exchange', name: 'notifications' }, rate: 1, payload: '{"notice": {{n}}}' }, 1);
      const channels = [
        ['email', 0],
        ['sms', 1],
        ['push', 2],
      ] as const;
      for (const [channel, row] of channels) {
        const queue = `notifications.${channel}`;
        await b.queue({ name: queue }, row);
        await b.bind({ source: 'notifications', destination: queue });
        b.consumer({ name: `${channel}-service`, queue, processingMs: 300 }, row);
      }
    },
  },
  {
    key: 'topic',
    title: msg('scenario.topic.title'),
    description: msg('scenario.topic.description'),
    async build(b) {
      await b.exchange({ name: 'events', type: 'topic' }, 1);
      b.producer(
        {
          name: 'store',
          target: { type: 'exchange', name: 'events' },
          routingKey: 'order.created|order.cancelled|order.paid|user.signup|user.cancelled',
          rate: 2,
          payload: '{"event": {{n}}}',
        },
        1,
      );
      const routes = [
        ['orders', 'order.*', 0],
        ['cancellations', '*.cancelled', 1],
        ['audit', '#', 2],
      ] as const;
      for (const [queue, routingKey, row] of routes) {
        await b.queue({ name: queue }, row);
        await b.bind({ source: 'events', destination: queue, routingKey });
        b.consumer({ name: `${queue}-consumer`, queue, processingMs: 200 }, row);
      }
    },
  },
  {
    key: 'dlq',
    title: msg('scenario.dlq.title'),
    description: msg('scenario.dlq.description'),
    async build(b) {
      await b.exchange({ name: 'payments', type: 'direct' }, 0);
      await b.exchange({ name: 'payments.dlx', type: 'fanout' }, 1, 'queue');
      await b.queue({ name: 'payments', deadLetterExchange: 'payments.dlx' }, 0);
      await b.queue({ name: 'payments.dlq' }, 1, 'consumer');
      await b.bind({ source: 'payments', destination: 'payments', routingKey: 'payment' });
      await b.bind({ source: 'payments.dlx', destination: 'payments.dlq' });
      b.producer(
        {
          name: 'checkout',
          target: { type: 'exchange', name: 'payments' },
          routingKey: 'payment',
          rate: 2,
          payload: '{"payment": {{n}}, "amount": {{rand}}}',
        },
        0,
      );
      b.consumer({ name: 'processor', queue: 'payments', processingMs: 300, failRate: 30, failAction: 'reject' }, 0);
    },
  },
  {
    key: 'retry',
    title: msg('scenario.retry.title'),
    description: msg('scenario.retry.description'),
    async build(b) {
      await b.exchange({ name: 'orders', type: 'direct' }, 0);
      await b.exchange({ name: 'orders.retry', type: 'direct' }, 1);
      await b.queue({ name: 'orders', deadLetterExchange: 'orders.retry' }, 0);
      await b.queue({ name: 'orders.wait', messageTtl: 5000, deadLetterExchange: 'orders' }, 1);
      await b.bind({ source: 'orders', destination: 'orders', routingKey: 'order' });
      await b.bind({ source: 'orders.retry', destination: 'orders.wait', routingKey: 'order' });
      b.producer({ name: 'orders-api', target: { type: 'exchange', name: 'orders' }, routingKey: 'order', rate: 1, payload: '{"order": {{n}}}' }, 0);
      b.consumer({ name: 'billing', queue: 'orders', processingMs: 400, failRate: 50, failAction: 'reject' }, 0);
    },
  },
  {
    key: 'headers',
    title: msg('scenario.headers.title'),
    description: msg('scenario.headers.description'),
    async build(b) {
      await b.exchange({ name: 'reports', type: 'headers' }, 0.5);
      b.producer({ name: 'pdf-generator', target: { type: 'exchange', name: 'reports' }, headers: { format: 'pdf', area: 'finance' }, rate: 1 }, 0);
      b.producer({ name: 'csv-generator', target: { type: 'exchange', name: 'reports' }, headers: { format: 'csv', area: 'sales' }, rate: 1 }, 1);
      await b.queue({ name: 'reports.pdf' }, 0);
      await b.queue({ name: 'reports.finance-or-sales' }, 1);
      await b.bind({ source: 'reports', destination: 'reports.pdf', arguments: { 'x-match': 'all', format: 'pdf' } });
      await b.bind({
        source: 'reports',
        destination: 'reports.finance-or-sales',
        arguments: { 'x-match': 'any', area: 'finance', format: 'csv' },
      });
      b.consumer({ name: 'printer', queue: 'reports.pdf', processingMs: 300 }, 0);
      b.consumer({ name: 'bi', queue: 'reports.finance-or-sales', processingMs: 300 }, 1);
    },
  },
];
