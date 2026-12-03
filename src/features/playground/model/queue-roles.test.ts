import { describe, expect, it } from 'vitest';
import type { Binding, Exchange, Queue } from '@/domain/broker';
import type { ProducerView, Topology } from '@/shared/contracts';
import { topologyDefaults } from '@/test/fakes';
import { classifyQueues } from './queue-roles';

const exchange = (name: string): Exchange => ({ name, type: 'direct', durable: true, autoDelete: false, internal: false, alternateExchange: null, rateIn: 0, rateOut: 0 });
const queue = (name: string, extra: Partial<Queue> = {}): Queue => ({
  name, type: 'classic', state: 'running', durable: true, autoDelete: false, exclusive: false, arguments: {}, policy: null,
  deadLetterExchange: null, deadLetterRoutingKey: null, messageTtl: null, maxLength: null,
  ready: 0, unacked: 0, messages: 0, consumers: 0, ratePublish: 0, rateDeliver: 0, rateAck: 0, rateRedeliver: 0, ...extra,
});
const bind = (source: string, destination: string, destinationType: Binding['destinationType'] = 'queue'): Binding => ({
  source, destination, destinationType, routingKey: '', arguments: {}, propertiesKey: '~',
});
const producer = (type: 'exchange' | 'queue', name: string) => ({ id: name, target: { type, name } }) as unknown as ProducerView;
const topo = (t: Partial<Topology>): Topology => ({ exchanges: [], queues: [], bindings: [], producers: [], consumers: [], layout: {}, connected: true, ...topologyDefaults, ...t });

describe('classifyQueues', () => {
  it('retry com TTL + DLX: a fila principal continua principal mesmo com a exchange de entrada sendo DLX', () => {
    const roles = classifyQueues(
      topo({
        exchanges: [exchange('pedidos'), exchange('pedidos.retry')],
        queues: [queue('pedidos', { deadLetterExchange: 'pedidos.retry' }), queue('pedidos.espera', { messageTtl: 5000, deadLetterExchange: 'pedidos' })],
        bindings: [bind('pedidos', 'pedidos'), bind('pedidos.retry', 'pedidos.espera')],
        producers: [producer('exchange', 'pedidos')],
      }),
    );
    expect(roles.get('pedidos')).toBe('main');
    expect(roles.get('pedidos.espera')).toBe('retry');
  });

  it('DLQ clássica: só recebe via DLX', () => {
    const roles = classifyQueues(
      topo({
        exchanges: [exchange('pag'), exchange('pag.dlx')],
        queues: [queue('pag', { deadLetterExchange: 'pag.dlx' }), queue('pag.dlq')],
        bindings: [bind('pag', 'pag'), bind('pag.dlx', 'pag.dlq')],
      }),
    );
    expect(roles.get('pag')).toBe('main');
    expect(roles.get('pag.dlq')).toBe('deadLetter');
  });

  it('segue bindings exchange → exchange até a DLX', () => {
    const roles = classifyQueues(
      topo({
        exchanges: [exchange('x'), exchange('dlx'), exchange('dlx.fanout')],
        queues: [queue('a', { deadLetterExchange: 'dlx' }), queue('mortas')],
        bindings: [bind('x', 'a'), bind('dlx', 'dlx.fanout', 'exchange'), bind('dlx.fanout', 'mortas')],
      }),
    );
    expect(roles.get('mortas')).toBe('deadLetter');
  });

  it('fila alimentada direto por um producer é principal', () => {
    const roles = classifyQueues(
      topo({ exchanges: [exchange('dlx')], queues: [queue('a', { deadLetterExchange: 'dlx' }), queue('b')], bindings: [bind('dlx', 'b')], producers: [producer('queue', 'b')] }),
    );
    expect(roles.get('b')).toBe('main');
  });
});
