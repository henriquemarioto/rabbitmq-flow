import { round1 } from '@/domain/shared/math';

interface Sample {
  t: number;
  v: number;
}

/**
 * Calcula taxas (unidades/s) a partir de contadores acumulados, usando relógio monotônico.
 * As taxas da Management API dependem do relógio do host, que oscila em VMs/WSL.
 */
export class CounterRateTracker {
  private readonly history = new Map<string, Sample[]>();

  constructor(
    private readonly windowMs = 10_000,
    private readonly now: () => number = () => performance.now(),
  ) {}

  rate(key: string, value: number | undefined | null): number {
    if (value === undefined || value === null) return 0;
    const t = this.now();
    let samples = this.history.get(key) ?? [];
    const last = samples.at(-1);
    if (last && value < last.v) samples = []; // contador zerou (recurso recriado)
    samples.push({ t, v: value });
    while (samples.length > 2 && t - samples[1]!.t > this.windowMs) samples.shift();
    this.history.set(key, samples);

    const first = samples[0]!;
    const seconds = (t - first.t) / 1000;
    if (seconds < 1) return 0;
    return round1((value - first.v) / seconds);
  }
}
