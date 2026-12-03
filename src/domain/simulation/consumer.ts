import { clamp } from '../shared/math';
import type { Randomness } from './randomness';

export const FAIL_ACTIONS = ['reject', 'requeue'] as const;
/** reject = nack sem requeue (vai para a DLX) | requeue = volta para a fila. */
export type FailAction = (typeof FAIL_ACTIONS)[number];

export type DeliveryOutcome = 'ack' | 'reject' | 'requeue';

export interface ConsumerStats {
  received: number;
  acked: number;
  rejected: number;
  requeued: number;
}

/** Consumer simulado: processa mensagens com latência e taxa de falha configuráveis. */
export interface Consumer {
  id: string;
  name: string;
  queue: string | null;
  prefetch: number;
  processingMs: number;
  autoAck: boolean;
  /** Percentual (0-100) de mensagens que "falham". */
  failRate: number;
  failAction: FailAction;
  /** Se deveria estar consumindo (retomado no boot/reconexão). */
  running: boolean;
  stats: ConsumerStats;
}

export type ConsumerSettings = Pick<Consumer, 'name' | 'queue' | 'prefetch' | 'processingMs' | 'autoAck' | 'failRate' | 'failAction'>;
export type ConsumerPatch = Partial<ConsumerSettings>;

/** Mudanças nesses campos exigem recriar o canal AMQP. */
const RESTART_FIELDS: ReadonlyArray<keyof ConsumerSettings> = ['queue', 'prefetch', 'autoAck'];

export const emptyStats = (): ConsumerStats => ({ received: 0, acked: 0, rejected: 0, requeued: 0 });

export function createConsumer(id: string, input: Partial<ConsumerSettings>): Consumer {
  return normalize({
    id,
    name: input.name?.trim() || 'consumer',
    queue: input.queue ?? null,
    prefetch: input.prefetch ?? 1,
    processingMs: input.processingMs ?? 500,
    autoAck: input.autoAck ?? false,
    failRate: input.failRate ?? 0,
    failAction: input.failAction ?? 'reject',
    running: false,
    stats: emptyStats(),
  });
}

export function applyConsumerPatch(consumer: Consumer, patch: ConsumerPatch): { consumer: Consumer; needsRestart: boolean } {
  const changed = (Object.keys(patch) as Array<keyof ConsumerSettings>).filter(
    (key) => patch[key] !== undefined && patch[key] !== consumer[key],
  );
  const next = normalize({ ...consumer, ...Object.fromEntries(changed.map((k) => [k, patch[k]])) });
  return { consumer: next, needsRestart: changed.some((key) => RESTART_FIELDS.includes(key)) };
}

/** Decide o destino de uma mensagem processada de acordo com a taxa de falha. */
export function decideOutcome(consumer: Pick<Consumer, 'failRate' | 'failAction'>, random: Randomness): DeliveryOutcome {
  const failed = random.next() * 100 < consumer.failRate;
  if (!failed) return 'ack';
  return consumer.failAction === 'requeue' ? 'requeue' : 'reject';
}

const OUTCOME_STAT: Record<DeliveryOutcome, keyof ConsumerStats> = { ack: 'acked', reject: 'rejected', requeue: 'requeued' };

export const recordReceived = (stats: ConsumerStats): ConsumerStats => ({ ...stats, received: stats.received + 1 });

export function recordOutcome(stats: ConsumerStats, outcome: DeliveryOutcome): ConsumerStats {
  const key = OUTCOME_STAT[outcome];
  return { ...stats, [key]: stats[key] + 1 };
}

function normalize(consumer: Consumer): Consumer {
  return {
    ...consumer,
    prefetch: Math.max(0, Math.trunc(consumer.prefetch)),
    processingMs: Math.max(0, consumer.processingMs),
    failRate: clamp(consumer.failRate, 0, 100),
  };
}
