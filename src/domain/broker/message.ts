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

/** Mensagem lida de uma fila sem consumi-la (get + requeue). */
export interface PeekedMessage {
  payload: string;
  routingKey: string;
  exchange: string;
  redelivered: boolean;
  deaths: DeathRecord[];
  headers: MessageHeaders;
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
