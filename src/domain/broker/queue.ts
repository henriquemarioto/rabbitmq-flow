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
  /** `x-max-length-bytes` do argumento ou da policy (ausente em fontes que não informam). */
  maxLengthBytes?: number | null;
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

/**
 * Fila sem nenhum limite: sem TTL de mensagem, sem max-length e sem max-length-bytes (por argumento
 * ou policy). Se os consumers pararem, ela cresce até o alarme de memória ou disco do broker.
 * Critério único do diagnóstico da fila e do painel de saúde.
 */
export function isUnboundedQueue(queue: Pick<Queue, 'messageTtl' | 'maxLength' | 'maxLengthBytes' | 'arguments'>): boolean {
  const argBytes = queue.arguments['x-max-length-bytes'];
  const maxLengthBytes = queue.maxLengthBytes ?? (typeof argBytes === 'number' ? argBytes : null);
  return queue.messageTtl === null && queue.maxLength === null && maxLengthBytes === null;
}
