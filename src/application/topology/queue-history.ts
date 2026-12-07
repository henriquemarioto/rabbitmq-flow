import { estimateDrain, type Queue, type QueueSample } from '@/domain/broker';
import type { QueueHistoryView } from '@/shared/contracts';
import type { Clock } from '../ports';

export interface QueueHistoryOptions {
  /** Intervalo mínimo entre amostras da mesma fila. */
  intervalMs: number;
  /** Amostras mais antigas que isso são descartadas. */
  retentionMs: number;
  /** Máximo de filas acompanhadas (a atualizada há mais tempo sai primeiro). */
  maxQueues: number;
}

export const DEFAULT_HISTORY_OPTIONS: QueueHistoryOptions = { intervalMs: 10_000, retentionMs: 3_600_000, maxQueues: 1000 };

/**
 * Histórico curto das filas, em memória e por sessão (trocar de conexão zera).
 * É alimentado pelo polling da topologia: só existe enquanto alguma aba do dashboard está aberta.
 * Memória limitada: no máximo `maxQueues` × (retenção / intervalo) amostras.
 */
export class QueueHistory {
  /** Ordem de inserção = ordem da última atualização (a primeira chave é a mais antiga). */
  private readonly series = new Map<string, QueueSample[]>();
  private readonly capacity: number;

  constructor(
    private readonly clock: Clock,
    private readonly options: QueueHistoryOptions = DEFAULT_HISTORY_OPTIONS,
  ) {
    this.capacity = Math.max(1, Math.ceil(options.retentionMs / options.intervalMs));
  }

  record(queues: readonly Queue[]): void {
    const now = this.clock.now().getTime();
    for (const queue of queues) {
      const samples = this.series.get(queue.name) ?? [];
      const last = samples.at(-1);
      if (last && now - last.t < this.options.intervalMs) continue;
      samples.push({ t: now, ready: queue.ready, unacked: queue.unacked, publishRate: queue.ratePublish, deliverRate: queue.rateDeliver });
      const cutoff = now - this.options.retentionMs;
      const firstKept = samples.findIndex((s) => s.t >= cutoff);
      if (firstKept > 0) samples.splice(0, firstKept);
      if (samples.length > this.capacity) samples.splice(0, samples.length - this.capacity);
      // Reinsere para marcar como atualizada agora.
      this.series.delete(queue.name);
      this.series.set(queue.name, samples);
    }
    while (this.series.size > this.options.maxQueues) {
      const oldest = this.series.keys().next().value;
      if (oldest === undefined) break;
      this.series.delete(oldest);
    }
  }

  get(name: string): QueueSample[] {
    const cutoff = this.clock.now().getTime() - this.options.retentionMs;
    return (this.series.get(name) ?? []).filter((s) => s.t >= cutoff);
  }

  /** Amostras + previsão de esvaziamento. */
  view(name: string): QueueHistoryView {
    const samples = this.get(name);
    return { samples, drain: estimateDrain(samples, this.clock.now().getTime()), intervalMs: this.options.intervalMs };
  }
}
