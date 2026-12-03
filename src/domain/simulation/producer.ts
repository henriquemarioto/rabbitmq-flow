import type { MessageHeaders, OutgoingMessage } from '../broker/message';
import { DEFAULT_EXCHANGE_NAME } from '../broker/exchange';
import { msg } from '@/i18n';
import { AppError } from '../shared/errors';
import { clamp } from '../shared/math';
import { renderPayload } from './payload-template';
import type { Randomness } from './randomness';
import { pickRoutingKey } from './routing-key';

export const PRODUCER_TARGET_TYPES = ['exchange', 'queue'] as const;
export type ProducerTargetType = (typeof PRODUCER_TARGET_TYPES)[number];

export interface ProducerTarget {
  type: ProducerTargetType;
  name: string;
}

/** Producer simulado: publica mensagens geradas a partir de um template. */
export interface Producer {
  id: string;
  name: string;
  target: ProducerTarget | null;
  routingKey: string;
  payload: string;
  headers: Record<string, string>;
  persistent: boolean;
  priority: number | null;
  expiration: number | null;
  /** msg/s no modo contínuo. */
  rate: number;
  published: number;
  /** Se estava publicando continuamente (retomado no boot). */
  autoStart: boolean;
}

export type ProducerSettings = Omit<Producer, 'id' | 'published' | 'autoStart'>;
export type ProducerPatch = Partial<ProducerSettings>;

export const PRODUCER_RATE = { min: 0.1, max: 50 } as const;
export const DEFAULT_PRODUCER_PAYLOAD = '{"order": {{n}}, "amount": {{rand}}, "ts": "{{ts}}"}';

export const clampProducerRate = (rate: number): number =>
  clamp(Number.isFinite(rate) && rate > 0 ? rate : 1, PRODUCER_RATE.min, PRODUCER_RATE.max);

export function createProducer(id: string, input: Partial<ProducerSettings>): Producer {
  return {
    id,
    name: input.name?.trim() || 'producer',
    target: input.target ?? null,
    routingKey: input.routingKey ?? '',
    payload: input.payload ?? DEFAULT_PRODUCER_PAYLOAD,
    headers: input.headers ?? {},
    persistent: input.persistent ?? true,
    priority: input.priority ?? null,
    expiration: input.expiration ?? null,
    rate: clampProducerRate(input.rate ?? 1),
    published: 0,
    autoStart: false,
  };
}

export function applyProducerPatch(producer: Producer, patch: ProducerPatch): Producer {
  const next: Producer = { ...producer, ...stripUndefined(patch) };
  return { ...next, rate: clampProducerRate(next.rate) };
}

/**
 * Gera a próxima mensagem do producer.
 * Destino "fila" publica pela default exchange (routing key = nome da fila).
 */
export function nextMessage(producer: Producer, ctx: { now: Date; random: Randomness }): OutgoingMessage {
  const target = producer.target;
  if (!target) throw AppError.precondition(msg('producer.notConnected'));
  const sequence = producer.published + 1;
  const toQueue = target.type === 'queue';
  return {
    exchange: toQueue ? DEFAULT_EXCHANGE_NAME : target.name,
    routingKey: toQueue ? target.name : pickRoutingKey(producer.routingKey, ctx.random),
    payload: renderPayload(producer.payload, { sequence, now: ctx.now, random: ctx.random }),
    headers: producer.headers as MessageHeaders,
    persistent: producer.persistent,
    priority: producer.priority,
    expiration: producer.expiration,
  };
}

export const targetsQueue = (producer: Producer, queue: string): boolean =>
  producer.target?.type === 'queue' && producer.target.name === queue;

function stripUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
