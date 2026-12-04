import { describe, expect, it } from 'vitest';
import type { ResourceKind } from '@/domain/access';
import { ROW_HEIGHT, type Layout } from '@/domain/layout';
import { SCENARIOS } from './catalog';
import { ScenarioBuilder } from './scenario-builder';
import { nextFreeRow, ScenarioInstaller, type ScenarioServices } from './scenario-installer';

/** Broker e simulação em memória: guarda só o que o instalador precisa conferir. */
function fakeWorld() {
  const world = {
    exchanges: new Map<string, unknown>(),
    queues: new Map<string, { deadLetter: unknown }>(),
    bindings: [] as { source: string; destination: string }[],
    producers: [] as { id: string; name: string; target: unknown }[],
    consumers: [] as { id: string; name: string; queue: string }[],
    layout: {} as Layout,
  };
  let id = 0;
  const services = {
    exchanges: { create: async (spec: { name: string }) => void world.exchanges.set(spec.name, spec) },
    queues: { create: async (spec: { name: string; deadLetter: unknown }) => void world.queues.set(spec.name, spec) },
    bindings: { create: async (spec: { source: string; destination: string }) => void world.bindings.push(spec) },
    producers: {
      list: () => world.producers,
      create: (input: { name: string; target: unknown }) => {
        const producer = { id: `p${++id}`, name: input.name, target: input.target };
        world.producers.push(producer);
        return producer;
      },
    },
    consumers: {
      list: () => world.consumers,
      create: (input: { name: string; queue: string }) => {
        const consumer = { id: `c${++id}`, name: input.name, queue: input.queue };
        world.consumers.push(consumer);
        return consumer;
      },
    },
    layout: {
      get: () => world.layout,
      place: (kind: string, key: string, position: { x: number; y: number }) => void (world.layout[`${kind}:${key}`] = position),
    },
  } as unknown as ScenarioServices;
  const exists = async (kind: ResourceKind, name: string) => (kind === 'queue' ? world.queues : world.exchanges).has(name);
  const install = (key: string) => {
    const builder = new ScenarioBuilder();
    SCENARIOS.find((s) => s.key === key)!.build(builder);
    return new ScenarioInstaller(services, exists).install(builder.steps);
  };
  return { world, install };
}

describe('ScenarioInstaller', () => {
  it('acrescenta o número da instância a todos os nomes e às referências entre eles', async () => {
    const { world, install } = fakeWorld();
    await install('dlq');

    expect([...world.exchanges.keys()]).toEqual(['payments-1', 'payments.dlx-1']);
    expect([...world.queues.keys()]).toEqual(['payments-1', 'payments.dlq-1']);
    expect(world.queues.get('payments-1')?.deadLetter).toEqual({ exchange: 'payments.dlx-1', routingKey: null });
    expect(world.bindings.map((b) => `${b.source}->${b.destination}`)).toEqual(['payments-1->payments-1', 'payments.dlx-1->payments.dlq-1']);
    expect(world.producers).toMatchObject([{ name: 'checkout-1', target: { type: 'exchange', name: 'payments-1' } }]);
    expect(world.consumers).toMatchObject([{ name: 'processor-1', queue: 'payments-1' }]);
  });

  it('carregar o mesmo cenário de novo cria outra instância, sem tocar na primeira', async () => {
    const { world, install } = fakeWorld();
    const first = await install('work-queue');
    const second = await install('work-queue');

    expect(first.instance).toBe(1);
    expect(second.instance).toBe(2);
    expect([...world.queues.keys()]).toEqual(['tasks-1', 'tasks-2']);
    expect(world.consumers.map((c) => `${c.name}@${c.queue}`)).toEqual(['worker-1-1@tasks-1', 'worker-2-1@tasks-1', 'worker-1-2@tasks-2', 'worker-2-2@tasks-2']);
    expect(second.producers).toHaveLength(1);
    expect(second.consumers).toHaveLength(2);
  });

  it('cenários diferentes com nomes em comum convivem (fila "orders" do topic e do retry)', async () => {
    const { world, install } = fakeWorld();
    await install('topic'); // fila orders-1
    const retry = await install('retry');
    expect(retry.instance).toBe(2);
    expect(world.queues.get('orders-1')?.deadLetter).toBeNull(); // a fila do topic continua intacta
    expect(world.exchanges.has('orders-2')).toBe(true);
    expect(world.queues.get('orders-2')?.deadLetter).toEqual({ exchange: 'orders.retry-2', routingKey: null });
  });

  it('pula o número se qualquer nome já existe, inclusive recurso criado fora do app', async () => {
    const { world, install } = fakeWorld();
    world.queues.set('payments.dlq-1', { deadLetter: null });
    const installed = await install('dlq');
    expect(installed.instance).toBe(2);
    expect(world.queues.has('payments-2')).toBe(true);
  });

  it('posiciona o cenário abaixo do que já está no canvas', async () => {
    const { world, install } = fakeWorld();
    await install('fanout'); // linhas 0 a 2
    await install('work-queue');
    const producerYs = world.producers.map((p) => world.layout[`producer:${p.id}`]!.y);
    expect(producerYs).toEqual([ROW_HEIGHT, (3 + 0.5) * ROW_HEIGHT]);
  });
});

describe('nextFreeRow', () => {
  it('é 0 com o canvas vazio e uma linha abaixo do nó mais baixo nos demais casos', () => {
    expect(nextFreeRow({})).toBe(0);
    expect(nextFreeRow({ a: { x: 0, y: -50 }, b: { x: 840, y: 2 * ROW_HEIGHT } })).toBe(3);
  });
});
