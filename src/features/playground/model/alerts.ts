import { ALERT_SEVERITY, type AlertSeverity, type QueueAlertKind } from '@/domain/broker';
import type { PlaygroundNode } from './graph-types';

export interface QueueAlert {
  queue: string;
  nodeId: string;
  kind: QueueAlertKind;
  severity: AlertSeverity;
}

/** Alertas das filas no canvas, os mais graves primeiro. */
export function collectAlerts(nodes: readonly PlaygroundNode[]): QueueAlert[] {
  return nodes
    .flatMap((node) =>
      node.type === 'queue'
        ? node.data.alerts.map((kind) => ({ queue: node.data.queue.name, nodeId: node.id, kind, severity: ALERT_SEVERITY[kind] }))
        : [],
    )
    .sort((a, b) => (a.severity === b.severity ? a.queue.localeCompare(b.queue) : a.severity === 'danger' ? -1 : 1));
}
