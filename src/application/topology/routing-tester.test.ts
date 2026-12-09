import { describe, expect, it } from 'vitest';
import type { BrokerAdmin } from '@/application/ports';
import type { Binding, Exchange, Queue } from '@/domain/broker';
import { RoutingTester } from './routing-tester';

const exchange = (name: string): Exchange => ({ name, type: 'fanout', durable: true, autoDelete: false, internal: false, alternateExchange: null, arguments: {}, rateIn: 0, rateOut: 0 });
const binding = (source: string, destination: string): Binding => ({ source, destination, destinationType: 'queue', routingKey: '', arguments: {}, propertiesKey: '~' });

function admin(): BrokerAdmin {
  return {
    listExchanges: async () => [exchange('app.in'), exchange('secret.in')],
    listQueues: async () => [{ name: 'app.q' }, { name: 'secret.q' }] as Queue[],
    listBindings: async () => [binding('app.in', 'app.q'), binding('app.in', 'secret.q'), binding('secret.in', 'app.q')],
  } as unknown as BrokerAdmin;
}

describe('RoutingTester', () => {
  it('sem padrões visíveis, devolve tudo', async () => {
    const result = await new RoutingTester(admin(), []).test({ exchange: 'app.in', routingKey: '', headers: {} });
    expect(result.queues.sort()).toEqual(['app.q', 'secret.q']);
    expect(result.hidden).toBe(0);
  });

  it('não revela filas fora de VISIBLE_RESOURCES, só a quantidade', async () => {
    const result = await new RoutingTester(admin(), ['app.*']).test({ exchange: 'app.in', routingKey: '', headers: {} });
    expect(result.queues).toEqual(['app.q']);
    expect(result.hidden).toBe(1);
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('adivinhar o nome de uma fila oculta (default exchange) dá a mesma resposta que um nome inexistente', async () => {
    const tester = new RoutingTester(admin(), ['app.*']);
    const guessed = await tester.test({ exchange: '', routingKey: 'secret.q', headers: {} });
    const missing = await tester.test({ exchange: '', routingKey: 'secret.x', headers: {} });
    expect(guessed).toEqual(missing);
    expect(guessed).toMatchObject({ queues: [], reason: 'noMatch', nearMisses: [], hidden: 0 });
  });

  it('exchange oculta é tratada como inexistente', async () => {
    const result = await new RoutingTester(admin(), ['app.*']).test({ exchange: 'secret.in', routingKey: '', headers: {} });
    expect(result).toMatchObject({ queues: [], reason: 'exchangeNotFound', steps: [] });
  });
});
