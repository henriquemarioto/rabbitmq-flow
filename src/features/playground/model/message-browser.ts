import { MOVED_FROM_HEADER, type PeekedMessage } from '@/domain/broker';
import type { MessageKey } from '@/i18n';

/** Motivos de dead-letter do RabbitMQ (`x-death[].reason`); `none` = a mensagem nunca morreu. */
export const DEATH_REASONS = ['rejected', 'expired', 'maxlen', 'delivery_limit', 'none', 'other'] as const;
export type DeathReason = (typeof DEATH_REASONS)[number];

/** Header que marca cópias republicadas pelo navegador de mensagens. */
export const REPUBLISHED_HEADER = 'x-flow-republished';

/** JSON indentado quando o conteúdo é JSON; senão, o texto como veio. */
export function prettyPayload(message: Pick<PeekedMessage, 'payload' | 'payloadEncoding'>): string {
  if (message.payloadEncoding !== 'string') return message.payload;
  const text = message.payload.trim();
  if (!text.startsWith('{') && !text.startsWith('[')) return message.payload;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return message.payload;
  }
}

/** Busca sem diferenciar maiúsculas no conteúdo, routing key, exchange e headers. */
export function searchMessages<M extends PeekedMessage>(messages: readonly M[], term: string): M[] {
  const needle = term.trim().toLowerCase();
  if (!needle) return [...messages];
  return messages.filter((m) =>
    [m.payload, m.routingKey, m.exchange, safeJson(m.headers)].some((field) => field.toLowerCase().includes(needle)),
  );
}

export interface DeathGroup<M> {
  /** `reason|queue` (estável, usado como chave na lista). */
  key: string;
  reason: DeathReason;
  /** Fila onde a mensagem morreu por último (`null` sem `x-death`). */
  queue: string | null;
  messages: M[];
}

/** Agrupa pela morte mais recente (o RabbitMQ põe a mais nova no início do `x-death`). */
export function groupByDeath<M extends PeekedMessage>(messages: readonly M[]): DeathGroup<M>[] {
  const groups = new Map<string, DeathGroup<M>>();
  for (const message of messages) {
    const newest = message.deaths[0];
    const reason: DeathReason = !newest ? 'none' : isKnownReason(newest.reason) ? newest.reason : 'other';
    const queue = newest?.queue ?? null;
    const key = `${reason}|${queue ?? ''}`;
    const group = groups.get(key) ?? { key, reason, queue, messages: [] };
    group.messages.push(message);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.messages.length - a.messages.length || a.key.localeCompare(b.key));
}

const isKnownReason = (reason: string): reason is DeathReason => reason !== 'none' && reason !== 'other' && (DEATH_REASONS as readonly string[]).includes(reason);

/** Uma linha JSON por mensagem (NDJSON), com o necessário para analisar ou reprocessar fora daqui. */
export function toNdjson(messages: readonly PeekedMessage[]): string {
  return messages
    .map((m) =>
      JSON.stringify({
        payload: m.payload,
        payloadEncoding: m.payloadEncoding,
        truncated: m.truncated,
        routingKey: m.routingKey,
        exchange: m.exchange,
        redelivered: m.redelivered,
        headers: m.headers,
        properties: m.properties,
      }),
    )
    .map((line) => `${line}\n`)
    .join('');
}

export interface RepublishDraft {
  target: { type: 'exchange' | 'queue'; name: string };
  routingKey: string;
  payload: string;
  /** Só texto: a publicação pela API aceita headers de texto. */
  headers: Record<string, string>;
  /** Headers que não eram texto (números, listas...) e foram convertidos. */
  nonStringHeaders: string[];
  persistent: boolean;
  priority: number | null;
}

/** Headers que descrevem a vida anterior da mensagem: a cópia republicada começa do zero. */
const isHistoryHeader = (key: string) =>
  key === 'x-death' || key.startsWith('x-first-death-') || key.startsWith('x-last-death-') || key === MOVED_FROM_HEADER;

/**
 * Rascunho para republicar uma cópia. Destino sugerido: a fila onde a mensagem morreu por último
 * (republicar na exchange de origem de uma DLQ a mandaria de volta para a própria DLQ);
 * sem `x-death`, a exchange e a routing key originais.
 */
export function republishDraft(message: PeekedMessage): RepublishDraft {
  const headers: Record<string, string> = {};
  const nonStringHeaders: string[] = [];
  for (const [key, value] of Object.entries(message.headers)) {
    if (isHistoryHeader(key)) continue;
    if (typeof value === 'string') headers[key] = value;
    else {
      headers[key] = typeof value === 'object' && value !== null ? safeJson(value) : String(value);
      nonStringHeaders.push(key);
    }
  }
  headers[REPUBLISHED_HEADER] = 'true';
  const origin = message.deaths[0]?.queue;
  const target: RepublishDraft['target'] = origin
    ? { type: 'queue', name: origin }
    : message.exchange
      ? { type: 'exchange', name: message.exchange }
      : { type: 'queue', name: message.routingKey };
  return {
    target,
    routingKey: message.routingKey,
    payload: message.payload,
    headers,
    nonStringHeaders,
    // delivery_mode 2 = persistente; sem a propriedade, o padrão do formulário de publicação (persistente).
    persistent: message.properties.deliveryMode !== 1,
    priority: message.properties.priority,
  };
}

/** Headers como texto editável: um `chave=valor` por linha (valores podem ter vírgulas). */
export const headerLines = (headers: Readonly<Record<string, string>>): string =>
  Object.entries(headers)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

/** Inverso de `headerLines`: só quebra de linha separa headers (JSON em valores continua inteiro). */
export function parseHeaderLines(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const at = line.indexOf('=');
    const key = at > 0 ? line.slice(0, at).trim() : '';
    if (key) headers[key] = line.slice(at + 1).trim();
  }
  return headers;
}

/** Republicar exige o conteúdo inteiro e em texto (o resto seria uma cópia corrompida). */
export function canRepublish(message: Pick<PeekedMessage, 'payloadEncoding' | 'truncated'>): { ok: true } | { ok: false; reason: MessageKey } {
  if (message.payloadEncoding !== 'string') return { ok: false, reason: 'browser.binary' };
  if (message.truncated) return { ok: false, reason: 'browser.truncated' };
  return { ok: true };
}

/** Nome do arquivo exportado: `<fila>-<data>.ndjson`, sem caracteres problemáticos. */
export function ndjsonFileName(queue: string, now: Date): string {
  const safe = queue.replace(/[^A-Za-z0-9._-]+/g, '_') || 'queue';
  return `${safe}-${now.toISOString().replace(/[:.]/g, '-')}.ndjson`;
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return '';
  }
}
