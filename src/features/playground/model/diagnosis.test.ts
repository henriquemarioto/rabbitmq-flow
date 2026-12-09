import { describe, expect, it } from 'vitest';
import type { Topology } from '@/shared/contracts';
import { queueConsumers } from './diagnosis';

describe('queueConsumers', () => {
  it('junta aplicações reais e consumers simulados ativos da fila', () => {
    const topology = {
      clients: [
        { consumes: [{ queue: 'q', consumers: 2, prefetch: 0, manualAck: true }, { queue: 'other', consumers: 1, prefetch: 5, manualAck: true }] },
      ],
      consumers: [
        { queue: 'q', active: true, prefetch: 10, autoAck: true },
        { queue: 'q', active: false, prefetch: 0, autoAck: false },
      ],
    } as unknown as Pick<Topology, 'clients' | 'consumers'>;
    expect(queueConsumers(topology, 'q')).toEqual([
      { prefetch: 0, ackRequired: true },
      { prefetch: 10, ackRequired: false },
    ]);
  });
});
