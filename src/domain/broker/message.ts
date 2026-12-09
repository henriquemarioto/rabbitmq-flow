export type MessageHeaders = Record<string, unknown>;

export interface OutgoingMessage {
  exchange: string;
  routingKey: string;
  payload: string;
  headers: MessageHeaders;
  persistent: boolean;
  priority: number | null;
  expiration: number | null;
}

/** Entrada do header `x-death`, adicionado pelo broker a cada dead-letter. */
export interface DeathRecord {
  reason: string;
  queue: string;
  count: number;
}

/** Propriedades AMQP básicas de uma mensagem lida (ausentes = `null`). */
export interface MessageProperties {
  contentType: string | null;
  deliveryMode: number | null;
  priority: number | null;
  messageId: string | null;
  correlationId: string | null;
  /** Segundos desde a época (como o AMQP define). */
  timestamp: number | null;
  type: string | null;
  appId: string | null;
  expiration: string | null;
}

/** Mensagem lida de uma fila sem consumi-la (get + requeue). */
export interface PeekedMessage {
  /** Texto, ou base64 quando o conteúdo não é UTF-8 válido (`payloadEncoding`). */
  payload: string;
  payloadEncoding: 'string' | 'base64';
  /** Tamanho real do conteúdo no broker (o `payload` pode vir cortado). */
  payloadBytes: number;
  /** O `payload` foi cortado (só os primeiros bytes são lidos). */
  truncated: boolean;
  routingKey: string;
  exchange: string;
  redelivered: boolean;
  deaths: DeathRecord[];
  headers: MessageHeaders;
  properties: MessageProperties;
}

export function readDeaths(headers: MessageHeaders | undefined): DeathRecord[] {
  const raw = headers?.['x-death'];
  if (!Array.isArray(raw)) return [];
  return raw.map((d: Record<string, unknown>) => ({
    reason: String(d.reason ?? ''),
    queue: String(d.queue ?? ''),
    count: Number(d.count ?? 0),
  }));
}
