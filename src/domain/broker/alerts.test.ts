import { describe, expect, it } from 'vitest';
import { queueAlerts } from './alerts';
import type { Queue } from './queue';

const queue = (extra: Partial<Queue>) => ({ messages: 0, consumers: 1, maxLength: null, ratePublish: 0, rateDeliver: 0, ...extra }) as Queue;

describe('queueAlerts', () => {
  it('fila saudável não alerta', () => {
    expect(queueAlerts(queue({ messages: 10, consumers: 2 }), { deadLetter: false })).toEqual([]);
  });

  it('DLQ com mensagens alerta, sem cobrar consumer', () => {
    expect(queueAlerts(queue({ messages: 3, consumers: 0 }), { deadLetter: true })).toEqual(['deadLetters']);
    expect(queueAlerts(queue({ messages: 0, consumers: 0 }), { deadLetter: true })).toEqual([]);
  });

  it('mensagens sem consumer', () => {
    expect(queueAlerts(queue({ messages: 1, consumers: 0 }), { deadLetter: false })).toEqual(['noConsumers']);
  });

  it('perto do max-length (80%)', () => {
    expect(queueAlerts(queue({ messages: 79, maxLength: 100 }), { deadLetter: false })).toEqual([]);
    expect(queueAlerts(queue({ messages: 80, maxLength: 100 }), { deadLetter: false })).toEqual(['nearMaxLength']);
  });

  it('backlog crescendo só com fila grande e entrada maior que saída', () => {
    expect(queueAlerts(queue({ messages: 5000, ratePublish: 10, rateDeliver: 2 }), { deadLetter: false })).toEqual(['backlogGrowing']);
    expect(queueAlerts(queue({ messages: 500, ratePublish: 10, rateDeliver: 2 }), { deadLetter: false })).toEqual([]);
    expect(queueAlerts(queue({ messages: 5000, ratePublish: 2, rateDeliver: 10 }), { deadLetter: false })).toEqual([]);
  });
});
