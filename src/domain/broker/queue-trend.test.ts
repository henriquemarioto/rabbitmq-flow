import { describe, expect, it } from 'vitest';
import { estimateDrain, type QueueSample } from './queue-trend';

const NOW = 1_000_000;
/** Amostras a cada 10 s terminando em NOW, com `ready` dado por `f(i)`. */
const series = (count: number, f: (i: number) => number, stepMs = 10_000): QueueSample[] =>
  Array.from({ length: count }, (_, i) => ({ t: NOW - (count - 1 - i) * stepMs, ready: f(i), unacked: 0, publishRate: 0, deliverRate: 0 }));

describe('estimateDrain', () => {
  it('queda linear: tempo até zerar', () => {
    // 1000 → 900 em 50 s: -2 msg/s, 900 restantes → 450 s.
    expect(estimateDrain(series(6, (i) => 1000 - i * 20), NOW)).toEqual({ kind: 'draining', seconds: 450 });
  });

  it('crescendo', () => {
    expect(estimateDrain(series(6, (i) => 100 + i * 10), NOW)).toEqual({ kind: 'growing' });
  });

  it('estável (variação abaixo do limiar)', () => {
    expect(estimateDrain(series(6, (i) => 100 + (i % 2)), NOW)).toEqual({ kind: 'stable' });
  });

  it('vazia', () => {
    expect(estimateDrain(series(2, (i) => (i === 1 ? 0 : 5)), NOW)).toEqual({ kind: 'empty' });
  });

  it('dados insuficientes: menos de 3 amostras ou menos de 30 s', () => {
    expect(estimateDrain([], NOW)).toEqual({ kind: 'insufficient' });
    expect(estimateDrain(series(2, (i) => 100 - i), NOW)).toEqual({ kind: 'insufficient' });
    expect(estimateDrain(series(5, (i) => 100 - i * 10, 5_000), NOW)).toEqual({ kind: 'insufficient' });
  });

  it('só os últimos 5 minutos contam', () => {
    const old = series(5, () => 10_000).map((s) => ({ ...s, t: s.t - 3_600_000 }));
    expect(estimateDrain([...old, ...series(4, (i) => 100 - i * 10)], NOW)).toMatchObject({ kind: 'draining' });
  });
});
