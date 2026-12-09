import { describe, expect, it } from 'vitest';
import { diagnoseQueue, type DiagnosisContext } from './diagnosis';
import type { Queue } from './queue';

const queue = (extra: Partial<Queue> = {}): Queue =>
  ({
    name: 'q',
    arguments: {},
    messages: 0,
    ready: 0,
    unacked: 0,
    consumers: 1,
    ratePublish: 0,
    rateDeliver: 0,
    rateAck: 0,
    rateRedeliver: 0,
    deadLetterExchange: 'dlx',
    messageTtl: 60_000,
    maxLength: null,
    ...extra,
  }) as Queue;

const ctx = (extra: Partial<DiagnosisContext> = {}): DiagnosisContext => ({ role: 'main', consumers: [], trend: null, ...extra });
const kinds = (q: Queue, c: DiagnosisContext = ctx()) => diagnoseQueue(q, c).map((d) => d.kind);

describe('diagnoseQueue', () => {
  it('fila saudável: nada a apontar', () => {
    expect(kinds(queue())).toEqual([]);
  });

  it('mensagens sem consumers (exceto em DLQ)', () => {
    expect(kinds(queue({ messages: 5, consumers: 0 }))).toContain('noConsumers');
    expect(kinds(queue({ messages: 5, consumers: 0 }), ctx({ role: 'deadLetter' }))).not.toContain('noConsumers');
  });

  it('consumers mais lentos que a entrada, com tendência de alta', () => {
    const slow = queue({ ratePublish: 20, rateDeliver: 10 });
    expect(kinds(slow, ctx({ trend: { kind: 'growing' } }))).toContain('consumersSlower');
    expect(kinds(slow, ctx({ trend: { kind: 'stable' } }))).not.toContain('consumersSlower');
    expect(kinds(queue({ ratePublish: 10.5, rateDeliver: 10 }), ctx({ trend: { kind: 'growing' } }))).not.toContain('consumersSlower');
  });

  it('unacked parado: sem ack e sem entregas', () => {
    expect(kinds(queue({ unacked: 3 }))).toContain('unackedStuck');
    expect(kinds(queue({ unacked: 3, rateAck: 1 }))).not.toContain('unackedStuck');
  });

  it('prefetch ilimitado só importa com ack manual', () => {
    expect(kinds(queue(), ctx({ consumers: [{ prefetch: 0, ackRequired: true }] }))).toContain('prefetchUnlimited');
    expect(kinds(queue(), ctx({ consumers: [{ prefetch: 0, ackRequired: false }] }))).not.toContain('prefetchUnlimited');
    expect(kinds(queue(), ctx({ consumers: [{ prefetch: 10, ackRequired: true }] }))).not.toContain('prefetchUnlimited');
  });

  it('sem dead letter em filas principais e de retry, não em DLQs', () => {
    expect(kinds(queue({ deadLetterExchange: null }))).toContain('noDeadLetter');
    expect(kinds(queue({ deadLetterExchange: null }), ctx({ role: 'retry' }))).toContain('noDeadLetter');
    expect(kinds(queue({ deadLetterExchange: null }), ctx({ role: 'deadLetter' }))).not.toContain('noDeadLetter');
  });

  it('sem limites (TTL ou tamanho); x-expires sozinho não limita', () => {
    expect(kinds(queue({ messageTtl: null }))).toContain('unbounded');
    expect(kinds(queue({ messageTtl: null, arguments: { 'x-expires': 1000 } }))).toContain('unbounded');
    expect(kinds(queue({ messageTtl: null, maxLength: 100 }))).not.toContain('unbounded');
    expect(kinds(queue({ messageTtl: null, arguments: { 'x-max-length-bytes': 1024 } }))).not.toContain('unbounded');
    expect(kinds(queue({ messageTtl: null, maxLengthBytes: 2048 }))).not.toContain('unbounded');
  });

  it('severidades', () => {
    const all = diagnoseQueue(queue({ messages: 5, consumers: 0, deadLetterExchange: null, messageTtl: null }), ctx());
    expect(all).toEqual([
      { kind: 'noConsumers', severity: 'danger' },
      { kind: 'noDeadLetter', severity: 'info' },
      { kind: 'unbounded', severity: 'info' },
    ]);
  });
});
