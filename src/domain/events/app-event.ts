import type { Message } from '@/i18n';

export const EVENT_TYPES = ['published', 'consumed', 'acked', 'rejected', 'requeued', 'returned', 'info', 'error'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Evento exibido no log do dashboard. */
export interface AppEvent {
  id: number;
  ts: number;
  type: EventType;
  source: string;
  /** Texto traduzível (o log é compartilhado: cada cliente o exibe no próprio idioma). */
  message: Message;
  payload?: string;
}

export type NewEvent = Omit<AppEvent, 'id' | 'ts'>;

export const PAYLOAD_PREVIEW_LENGTH = 300;
export const previewPayload = (payload: string): string => payload.slice(0, PAYLOAD_PREVIEW_LENGTH);
