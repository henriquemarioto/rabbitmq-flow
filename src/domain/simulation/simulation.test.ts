import { describe, expect, it } from 'vitest';
import { fixedRandom } from '@/test/fakes';
import { applyConsumerPatch, createConsumer, decideOutcome, recordOutcome } from './consumer';
import { renderPayload } from './payload-template';
import { applyProducerPatch, createProducer, nextMessage, PRODUCER_RATE } from './producer';
import { pickRoutingKey } from './routing-key';

describe('payload template', () => {
  it('substitui todas as variáveis', () => {
    const out = renderPayload('{"n": {{n}}, "r": {{rand}}, "ts": "{{ts}}", "id": "{{uuid}}"}', {
      sequence: 7,
      now: new Date('2026-01-01T00:00:00Z'),
      random: fixedRandom(0.5),
    });
    expect(JSON.parse(out)).toEqual({ n: 7, r: 500, ts: '2026-01-01T00:00:00.000Z', id: 'uuid-1' });
  });
});

describe('routing key', () => {
  it('sorteia entre opções separadas por |', () => {
    expect(pickRoutingKey('a | b | c', fixedRandom(0))).toBe('a');
    expect(pickRoutingKey('a | b | c', fixedRandom(0.99))).toBe('c');
    expect(pickRoutingKey('', fixedRandom(0.3))).toBe('');
  });
});

describe('producer', () => {
  it('limita a taxa ao intervalo permitido', () => {
    expect(createProducer('p', { rate: 1000 }).rate).toBe(PRODUCER_RATE.max);
    expect(applyProducerPatch(createProducer('p', {}), { rate: 0.001 }).rate).toBe(PRODUCER_RATE.min);
  });

  it('publica numa fila pela default exchange', () => {
    const producer = createProducer('p', { target: { type: 'queue', name: 'tarefas' }, routingKey: 'ignorada', payload: '{{n}}' });
    const message = nextMessage(producer, { now: new Date(), random: fixedRandom(0) });
    expect(message).toMatchObject({ exchange: '', routingKey: 'tarefas', payload: '1' });
  });

  it('exige destino para publicar', () => {
    expect(() => nextMessage(createProducer('p', {}), { now: new Date(), random: fixedRandom(0) })).toThrow(/Conecte/);
  });
});

describe('consumer', () => {
  it('decide o resultado conforme a taxa de falha', () => {
    expect(decideOutcome({ failRate: 30, failAction: 'reject' }, fixedRandom(0.5))).toBe('ack');
    expect(decideOutcome({ failRate: 30, failAction: 'reject' }, fixedRandom(0.1))).toBe('reject');
    expect(decideOutcome({ failRate: 30, failAction: 'requeue' }, fixedRandom(0.1))).toBe('requeue');
  });

  it('sinaliza reinício apenas para campos que afetam o canal', () => {
    const consumer = createConsumer('c', { queue: 'q', prefetch: 1 });
    expect(applyConsumerPatch(consumer, { failRate: 50 }).needsRestart).toBe(false);
    expect(applyConsumerPatch(consumer, { prefetch: 5 }).needsRestart).toBe(true);
    expect(applyConsumerPatch(consumer, { prefetch: 1 }).needsRestart).toBe(false);
  });

  it('contabiliza resultados sem mutar', () => {
    const stats = createConsumer('c', {}).stats;
    const next = recordOutcome(stats, 'reject');
    expect(next.rejected).toBe(1);
    expect(stats.rejected).toBe(0);
  });
});
