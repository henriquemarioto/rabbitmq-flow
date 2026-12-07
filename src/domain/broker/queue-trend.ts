/** Amostra periódica de uma fila (para histórico e previsão de esvaziamento). */
export interface QueueSample {
  /** Instante em ms (epoch). */
  t: number;
  ready: number;
  unacked: number;
  publishRate: number;
  deliverRate: number;
}

export type DrainEstimate =
  | { kind: 'empty' }
  | { kind: 'draining'; seconds: number }
  | { kind: 'growing' }
  | { kind: 'stable' }
  | { kind: 'insufficient' };

/** Janela usada na tendência: o passado distante não diz muito sobre o ritmo atual. */
export const DRAIN_WINDOW_MS = 5 * 60_000;
export const DRAIN_MIN_SAMPLES = 3;
export const DRAIN_MIN_SPAN_MS = 30_000;
/** Inclinação abaixo disso (msg/s) é ruído: a fila está estável. */
export const DRAIN_SLOPE_EPSILON = 0.05;

/**
 * Estima quando a fila esvazia pela inclinação (mínimos quadrados) de `ready` nos últimos 5 minutos.
 * Exige ao menos 3 amostras cobrindo 30 s; com menos, a previsão seria chute.
 */
export function estimateDrain(samples: readonly QueueSample[], now: number): DrainEstimate {
  const last = samples.at(-1);
  if (last && last.ready === 0) return { kind: 'empty' };
  const recent = samples.filter((s) => s.t >= now - DRAIN_WINDOW_MS && s.t <= now);
  const first = recent[0];
  const latest = recent.at(-1);
  if (!first || !latest || recent.length < DRAIN_MIN_SAMPLES || latest.t - first.t < DRAIN_MIN_SPAN_MS) return { kind: 'insufficient' };

  const slope = slopePerSecond(recent);
  if (slope < -DRAIN_SLOPE_EPSILON) return { kind: 'draining', seconds: Math.ceil(latest.ready / -slope) };
  if (slope > DRAIN_SLOPE_EPSILON) return { kind: 'growing' };
  return { kind: 'stable' };
}

/** Inclinação da reta de mínimos quadrados de `ready` × tempo, em mensagens por segundo. */
function slopePerSecond(samples: readonly QueueSample[]): number {
  const origin = samples[0]?.t ?? 0;
  const xs = samples.map((s) => (s.t - origin) / 1000);
  const ys = samples.map((s) => s.ready);
  const n = samples.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] ?? 0) - meanX;
    num += dx * ((ys[i] ?? 0) - meanY);
    den += dx * dx;
  }
  return den === 0 ? 0 : num / den;
}
