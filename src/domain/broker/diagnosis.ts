import type { DrainEstimate } from './queue-trend';
import type { Queue } from './queue';

/**
 * Diagnóstico de uma fila: problemas prováveis com explicação (o texto fica no i18n,
 * `diagnosis.<kind>.title` e `.hint`). Complementa os alertas (`queueAlerts`), que só sinalizam.
 */
export const DIAGNOSIS_KINDS = ['noConsumers', 'consumersSlower', 'unackedStuck', 'prefetchUnlimited', 'noDeadLetter', 'unbounded'] as const;
export type DiagnosisKind = (typeof DIAGNOSIS_KINDS)[number];
export type DiagnosisSeverity = 'info' | 'warning' | 'danger';

export interface QueueDiagnosis {
  kind: DiagnosisKind;
  severity: DiagnosisSeverity;
}

/** Papel da fila no fluxo (ver `classifyQueues` na interface). */
export type QueueFlowRole = 'main' | 'deadLetter' | 'retry';

export interface DiagnosisContext {
  role: QueueFlowRole;
  /** Consumers conhecidos da fila (aplicações reais e simulados). */
  consumers: readonly { prefetch: number; ackRequired: boolean }[];
  trend: DrainEstimate | null;
}

/** Entrada acima da saída por mais de 10% (margem para o ruído das taxas). */
export const SLOWER_RATIO = 1.1;

export function diagnoseQueue(queue: Queue, ctx: DiagnosisContext): QueueDiagnosis[] {
  const result: QueueDiagnosis[] = [];
  const isDeadLetter = ctx.role === 'deadLetter';

  // Numa DLQ, ficar sem consumer é o normal (alguém olha e reprocessa).
  if (!isDeadLetter && queue.messages > 0 && queue.consumers === 0) result.push({ kind: 'noConsumers', severity: 'danger' });
  if (queue.consumers > 0 && queue.ratePublish > queue.rateDeliver * SLOWER_RATIO && ctx.trend?.kind === 'growing') {
    result.push({ kind: 'consumersSlower', severity: 'warning' });
  }
  // Mensagens entregues e nunca confirmadas: consumer travado ou esquecendo o ack.
  if (queue.unacked > 0 && queue.rateAck === 0 && queue.rateDeliver === 0) result.push({ kind: 'unackedStuck', severity: 'warning' });
  // Sem prefetch e com ack manual, o broker empurra tudo para o consumer (memória e redistribuição ruins).
  if (ctx.consumers.some((c) => c.prefetch === 0 && c.ackRequired)) result.push({ kind: 'prefetchUnlimited', severity: 'warning' });
  if (!isDeadLetter && !queue.deadLetterExchange) result.push({ kind: 'noDeadLetter', severity: 'info' });
  if (queue.messageTtl === null && queue.maxLength === null && !hasMaxLengthBytes(queue)) result.push({ kind: 'unbounded', severity: 'info' });
  return result;
}

/** `x-max-length-bytes` também limita a fila (não há campo próprio em `Queue`). */
const hasMaxLengthBytes = (queue: Queue) => typeof queue.arguments['x-max-length-bytes'] === 'number';
