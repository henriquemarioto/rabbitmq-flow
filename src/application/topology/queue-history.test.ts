import { describe, expect, it } from 'vitest';
import type { Queue } from '@/domain/broker';
import { QueueHistory } from './queue-history';

const queue = (name: string, ready = 0): Queue => ({ name, ready, unacked: 0, ratePublish: 1, rateDeliver: 2 }) as Queue;

function setup(options = { intervalMs: 10_000, retentionMs: 60_000, maxQueues: 3 }) {
  let now = 0;
  const history = new QueueHistory({ now: () => new Date(now) }, options);
  return { history, advance: (ms: number) => (now += ms) };
}

describe('QueueHistory', () => {
  it('respeita o intervalo mínimo entre amostras', () => {
    const { history, advance } = setup();
    history.record([queue('q', 1)]);
    advance(5_000);
    history.record([queue('q', 2)]);
    advance(5_000);
    history.record([queue('q', 3)]);
    expect(history.get('q').map((s) => s.ready)).toEqual([1, 3]);
    expect(history.get('q')[0]).toEqual({ t: 0, ready: 1, unacked: 0, publishRate: 1, deliverRate: 2 });
  });

  it('descarta amostras fora da retenção (e limita o buffer)', () => {
    const { history, advance } = setup();
    for (let i = 0; i < 10; i++) {
      history.record([queue('q', i)]);
      advance(10_000);
    }
    // Retenção de 60 s com amostras a cada 10 s: no máximo 6 amostras guardadas.
    const kept = history.get('q');
    expect(kept.length).toBeLessThanOrEqual(6);
    expect(kept.at(-1)?.ready).toBe(9);
  });

  it('acima do limite de filas, sai a atualizada há mais tempo', () => {
    const { history, advance } = setup();
    history.record([queue('a'), queue('b'), queue('c')]);
    advance(10_000);
    history.record([queue('a'), queue('c')]);
    history.record([queue('d')]);
    expect(history.get('b')).toEqual([]);
    expect(history.get('a')).toHaveLength(2);
    expect(history.get('d')).toHaveLength(1);
  });

  it('view traz a previsão de esvaziamento', () => {
    const { history, advance } = setup({ intervalMs: 10_000, retentionMs: 3_600_000, maxQueues: 10 });
    for (const ready of [100, 80, 60, 40]) {
      history.record([queue('q', ready)]);
      advance(10_000);
    }
    expect(history.view('q').drain).toMatchObject({ kind: 'draining' });
    expect(history.view('nope')).toEqual({ samples: [], drain: { kind: 'insufficient' }, intervalMs: 10_000 });
  });
});
