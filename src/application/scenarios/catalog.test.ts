import { describe, expect, it } from 'vitest';
import { ROW_HEIGHT } from '@/domain/layout';
import type { Layout } from '@/domain/layout';
import { SCENARIOS } from './catalog';
import { ScenarioBuilder, type ScenarioServices } from './scenario-builder';

/** Monta cada cenário com serviços falsos e captura só as posições. */
async function layoutOf(key: string): Promise<Layout> {
  const layout: Layout = {};
  let id = 0;
  const services = {
    exchanges: { create: async () => undefined },
    queues: { create: async () => undefined },
    bindings: { create: async () => undefined },
    producers: { create: () => ({ id: `p${++id}` }) },
    consumers: { create: () => ({ id: `c${++id}` }) },
    layout: { place: (kind: string, key: string, position: { x: number; y: number }) => (layout[`${kind}:${key}`] = position) },
  } as unknown as ScenarioServices;
  await SCENARIOS.find((s) => s.key === key)!.build(new ScenarioBuilder(services));
  return layout;
}

describe('layout dos cenários', () => {
  it.each(SCENARIOS.map((s) => s.key))('%s: nós da mesma coluna ficam a pelo menos uma linha de distância', async (key) => {
    const byColumn = new Map<number, number[]>();
    for (const { x, y } of Object.values(await layoutOf(key))) byColumn.set(x, [...(byColumn.get(x) ?? []), y]);
    for (const ys of byColumn.values()) {
      const sorted = [...ys].sort((a, b) => a - b);
      sorted.slice(1).forEach((y, i) => expect(y - sorted[i]!).toBeGreaterThanOrEqual(ROW_HEIGHT));
    }
  });
});
