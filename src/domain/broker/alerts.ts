import type { Queue } from './queue';

/**
 * Sinais de problema numa fila, calculados só com o que a topologia já traz:
 * - `deadLetters`: DLQ com mensagens (algo está falhando);
 * - `nearMaxLength`: ≥ 80% do `max-length` (vai começar a descartar ou recusar);
 * - `noConsumers`: mensagens acumulando sem ninguém consumindo;
 * - `backlogGrowing`: entra mais do que sai, com fila já grande.
 */
export const QUEUE_ALERTS = ['deadLetters', 'nearMaxLength', 'noConsumers', 'backlogGrowing'] as const;
export type QueueAlertKind = (typeof QUEUE_ALERTS)[number];
export type AlertSeverity = 'danger' | 'warning';

export const ALERT_SEVERITY: Record<QueueAlertKind, AlertSeverity> = {
  deadLetters: 'danger',
  nearMaxLength: 'danger',
  noConsumers: 'warning',
  backlogGrowing: 'warning',
};

export const NEAR_MAX_LENGTH_RATIO = 0.8;
export const BACKLOG_THRESHOLD = 1000;

export function queueAlerts(queue: Queue, context: { deadLetter: boolean }): QueueAlertKind[] {
  const alerts: QueueAlertKind[] = [];
  if (context.deadLetter && queue.messages > 0) alerts.push('deadLetters');
  if (queue.maxLength !== null && queue.maxLength > 0 && queue.messages >= queue.maxLength * NEAR_MAX_LENGTH_RATIO) alerts.push('nearMaxLength');
  // Numa DLQ, ficar sem consumer é o normal: o alerta dela é ter mensagens.
  if (!context.deadLetter && queue.messages > 0 && queue.consumers === 0) alerts.push('noConsumers');
  if (queue.messages > BACKLOG_THRESHOLD && queue.ratePublish > queue.rateDeliver) alerts.push('backlogGrowing');
  return alerts;
}
