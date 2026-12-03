export const QUEUE_TYPES = ['classic', 'quorum'] as const;
export type QueueType = (typeof QUEUE_TYPES)[number];

export const QUEUE_OVERFLOW_POLICIES = ['drop-head', 'reject-publish', 'reject-publish-dlx'] as const;
export type QueueOverflow = (typeof QUEUE_OVERFLOW_POLICIES)[number];

/** Dados para declarar uma fila. */
export interface QueueSpec {
  name: string;
  type: QueueType;
  durable: boolean;
  autoDelete: boolean;
  messageTtl: number | null;
  maxLength: number | null;
  overflow: QueueOverflow | null;
  maxPriority: number | null;
  deliveryLimit: number | null;
  singleActiveConsumer: boolean;
  expires: number | null;
  deadLetter: DeadLetterSpec | null;
}

export interface DeadLetterSpec {
  exchange: string;
  routingKey: string | null;
}

export interface QueueRates {
  ratePublish: number;
  rateDeliver: number;
  rateAck: number;
  rateRedeliver: number;
}

/** Fila como existe no broker. */
export interface Queue extends QueueRates {
  name: string;
  type: QueueType;
  state: string;
  durable: boolean;
  autoDelete: boolean;
  exclusive: boolean;
  arguments: Record<string, unknown>;
  policy: string | null;
  deadLetterExchange: string | null;
  deadLetterRoutingKey: string | null;
  messageTtl: number | null;
  maxLength: number | null;
  ready: number;
  unacked: number;
  messages: number;
  consumers: number;
}

/** Quorum queues são sempre duráveis e nunca auto-delete. */
export function normalizeQueueSpec(spec: QueueSpec): QueueSpec {
  if (spec.type !== 'quorum') return { ...spec, deliveryLimit: null };
  return { ...spec, durable: true, autoDelete: false, maxPriority: null };
}

/** Convenção usada pelo atalho "criar DLX + DLQ". */
export const deadLetterNamesFor = (queue: string) => ({ exchange: `${queue}.dlx`, queue: `${queue}.dlq` });

/** Prefixo das policies de DLX criadas pelo app (policies podem mudar depois que a fila existe; x-arguments não). */
export const DLX_POLICY_PREFIX = 'demo-dlx.';
