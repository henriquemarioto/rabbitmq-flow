/** Formato (parcial) das respostas da Management HTTP API. */
type MessageStats = Partial<Record<'publish' | 'publish_in' | 'publish_out' | 'deliver_get' | 'ack' | 'redeliver', number>> & {
  publish_details?: { rate: number };
  deliver_get_details?: { rate: number };
};

export interface MgmtExchange {
  name: string;
  type: string;
  durable: boolean;
  auto_delete: boolean;
  internal: boolean;
  arguments?: Record<string, unknown>;
  message_stats?: MessageStats;
}

export interface MgmtQueue {
  name: string;
  type?: string;
  state?: string;
  durable: boolean;
  auto_delete: boolean;
  exclusive: boolean;
  arguments?: Record<string, unknown>;
  policy?: string | null;
  effective_policy_definition?: Record<string, unknown>;
  messages_ready?: number;
  messages_unacknowledged?: number;
  consumers?: number;
  message_stats?: MessageStats;
}

export interface MgmtBinding {
  source: string;
  destination: string;
  destination_type: 'queue' | 'exchange';
  routing_key: string;
  arguments?: Record<string, unknown>;
  properties_key: string;
}

export interface MgmtPolicy {
  name: string;
  pattern?: string;
  'apply-to'?: string;
  definition?: Record<string, unknown>;
  priority?: number;
}

/** `GET /api/nodes`. Os campos variam entre versões (ex.: `sockets_*` não existe no 4.x). */
export interface MgmtNode {
  name: string;
  running?: boolean;
  mem_used?: number;
  mem_limit?: number;
  mem_alarm?: boolean;
  disk_free?: number;
  disk_free_limit?: number;
  disk_free_alarm?: boolean;
  fd_used?: unknown;
  fd_total?: unknown;
  sockets_used?: unknown;
  sockets_total?: unknown;
}

type RateDetails = { rate?: number };

export interface MgmtMessage {
  payload: string;
  payload_encoding?: 'string' | 'base64';
  payload_bytes?: number;
  routing_key: string;
  exchange: string;
  redelivered: boolean;
  properties?: {
    headers?: Record<string, unknown>;
    content_type?: string;
    delivery_mode?: number;
    priority?: number;
    message_id?: string;
    correlation_id?: string;
    timestamp?: number;
    type?: string;
    app_id?: string;
    expiration?: string;
  };
}

export interface MgmtOverview {
  rabbitmq_version: string;
  node: string;
  queue_totals?: { messages?: number; messages_ready?: number; messages_unacknowledged?: number };
  message_stats?: MessageStats;
  /** Ausente em versões antigas. */
  churn_rates?: {
    connection_created_details?: RateDetails;
    connection_closed_details?: RateDetails;
    channel_created_details?: RateDetails;
  };
}

export interface MgmtConnection {
  name: string;
  user?: string;
  peer_host?: string;
  user_provided_name?: string;
  client_properties?: { connection_name?: string; product?: string };
  state?: string;
  channels?: number;
}

export interface MgmtChannel {
  name: string;
  connection_details?: { name?: string };
  message_stats?: { publish?: number };
}

export interface MgmtConsumer {
  queue?: { name?: string };
  channel_details?: { connection_name?: string };
  prefetch_count?: number;
  ack_required?: boolean;
}
