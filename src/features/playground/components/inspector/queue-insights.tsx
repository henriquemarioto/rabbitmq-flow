'use client';

import { diagnoseQueue, type Queue } from '@/domain/broker';
import type { Topology } from '@/shared/contracts';
import { useQueueHistory } from '../../hooks/use-queue-history';
import { queueConsumers } from '../../model/diagnosis';
import type { QueueRole } from '../../model/queue-roles';
import { QueueDiagnosis } from './queue-diagnosis';
import { QueueTrend } from './queue-trend';

/** Tendência + diagnóstico da fila. Remonte com `key` ao trocar de fila (o histórico é por fila). */
export function QueueInsights({ queue, role, topology }: { queue: Queue; role: QueueRole; topology: Topology }) {
  const history = useQueueHistory(queue.name);
  const items = diagnoseQueue(queue, { role, consumers: queueConsumers(topology, queue.name), trend: history?.drain ?? null });
  return (
    <>
      <QueueDiagnosis items={items} />
      <QueueTrend history={history} />
    </>
  );
}
