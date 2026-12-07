import { describe, expect, it } from 'vitest';
import type { Queue } from '@/domain/broker';
import { FakeBrokerAdmin } from '@/test/fake-broker-admin';
import { fakeBus, testGuard } from '@/test/fakes';
import { GetTopology, type GetTopologyDeps } from './get-topology';
import type { QueueHistory } from './queue-history';

function setup() {
  const recorded: string[][] = [];
  const history = { record: (queues: readonly Queue[]) => void recorded.push(queues.map((q) => q.name)) } as unknown as QueueHistory;
  const deps = {
    admin: new FakeBrokerAdmin({ queue: ['a', 'b'] }),
    guard: testGuard(),
    settings: {},
    bus: fakeBus(),
    producers: { list: () => [] },
    consumers: { list: () => [] },
    inflight: { inflightByQueue: () => ({}) },
    layout: { get: () => ({}) },
    view: { visible: [], maxResources: 300 },
    connectionName: 'flow',
    history,
  } as unknown as GetTopologyDeps;
  return { topology: new GetTopology(deps), recorded };
}

describe('GetTopology (histórico)', () => {
  it('amostra as filas exibidas a cada leitura', async () => {
    const { topology, recorded } = setup();
    await topology.execute({ search: ['a'] });
    expect(recorded).toEqual([['a']]);
  });

  it('a exportação (sem limite) não amostra', async () => {
    const { topology, recorded } = setup();
    await topology.execute({ unlimited: true });
    expect(recorded).toEqual([]);
  });
});
