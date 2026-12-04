import { describe, expect, it } from 'vitest';
import { gridPosition, ROW_HEIGHT } from '@/domain/layout';
import { SCENARIOS } from './catalog';
import { ScenarioBuilder, type ScenarioStep } from './scenario-builder';

const stepsOf = (key: string): readonly ScenarioStep[] => {
  const builder = new ScenarioBuilder();
  SCENARIOS.find((s) => s.key === key)!.build(builder);
  return builder.steps;
};

const keys = SCENARIOS.map((s) => s.key);

describe('catálogo de cenários', () => {
  it.each(keys)('%s: nós da mesma coluna ficam a pelo menos uma linha de distância', (key) => {
    const byColumn = new Map<number, number[]>();
    for (const step of stepsOf(key)) {
      if (step.kind === 'binding') continue;
      const column = step.kind === 'producer' || step.kind === 'consumer' ? step.kind : step.column;
      const { x, y } = gridPosition(column, step.row);
      byColumn.set(x, [...(byColumn.get(x) ?? []), y]);
    }
    for (const ys of byColumn.values()) {
      const sorted = [...ys].sort((a, b) => a - b);
      sorted.slice(1).forEach((y, i) => expect(y - sorted[i]!).toBeGreaterThanOrEqual(ROW_HEIGHT));
    }
  });

  it.each(keys)('%s: bindings, DLX, producers e consumers só referenciam recursos do próprio cenário', (key) => {
    const steps = stepsOf(key);
    const exchanges = new Set(steps.flatMap((s) => (s.kind === 'exchange' ? [s.input.name] : [])));
    const queues = new Set(steps.flatMap((s) => (s.kind === 'queue' ? [s.input.name] : [])));
    const declared = { exchange: exchanges, queue: queues };
    for (const step of steps) {
      if (step.kind === 'binding') {
        expect(exchanges).toContain(step.input.source);
        expect(declared[step.input.destinationType ?? 'queue']).toContain(step.input.destination);
      }
      if (step.kind === 'queue' && step.input.deadLetterExchange) expect(exchanges).toContain(step.input.deadLetterExchange);
      if (step.kind === 'producer' && step.input.target) expect(declared[step.input.target.type]).toContain(step.input.target.name);
      if (step.kind === 'consumer' && step.input.queue) expect(queues).toContain(step.input.queue);
    }
  });
});
