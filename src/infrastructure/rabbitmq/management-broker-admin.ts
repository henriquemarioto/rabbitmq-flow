import type { BrokerAdmin } from '@/application/ports';
import {
  DLX_POLICY_PREFIX,
  EXCHANGE_TYPES,
  QUEUE_TYPES,
  isStandardExchangeType,
  isSystemExchange,
  readDeaths,
  type Binding,
  type BindingRef,
  type BindingSpec,
  type BrokerDiagnostics,
  type BrokerOverview,
  type ClientActivity,
  type DeadLetterSpec,
  type Exchange,
  type ExchangeSpec,
  type ExchangeType,
  type PeekedMessage,
  type Policy,
  type Queue,
  type QueueSpec,
  type QueueType,
} from '@/domain/broker';
import type { ResourceKind } from '@/domain/access';
import { isAppError } from '@/domain/shared/errors';
import { round1 } from '@/domain/shared/math';
import type { CounterRateTracker } from './counter-rate-tracker';
import type { HttpMethod, ManagementClient } from './management-client';
import { TtlCache } from './ttl-cache';
import type { MgmtBinding, MgmtChannel, MgmtConnection, MgmtConsumer, MgmtExchange, MgmtMessage, MgmtNode, MgmtOverview, MgmtPolicy, MgmtQueue } from './management-types';

const DLX_POLICY_PRIORITY = 10;
/** Bytes lidos de cada mensagem ao espiar (o resto fica no broker; `truncated` avisa a interface). */
const PEEK_TRUNCATE_BYTES = 5000;

const conditions = (flags: Record<string, boolean | undefined>) => {
  const active = Object.entries(flags).filter(([, on]) => on).map(([key]) => `${key}=true`);
  return active.length ? `?${active.join('&')}` : '';
};
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asNumber = (v: unknown): number | null => (typeof v === 'number' ? v : null);
const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export class ManagementBrokerAdmin implements BrokerAdmin {
  private readonly cache: TtlCache;

  constructor(
    private readonly client: ManagementClient,
    private readonly rates: CounterRateTracker,
    options: { cacheMs?: number } = {},
  ) {
    this.cache = new TtlCache(options.cacheMs ?? 0);
  }

  /** Toda escrita invalida as listagens em cache (a próxima leitura já reflete a mudança). */
  private async write<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    try {
      return await this.client.request<T>(method, path, body);
    } finally {
      this.cache.clear();
    }
  }

  private get vhost() {
    return this.client.vhost;
  }

  // ------------------------------------------------------------------ leitura

  async listExchanges({ includeSystem = false } = {}): Promise<Exchange[]> {
    const all = await this.cache.get('exchanges', async () => {
      const raw = await this.client.request<MgmtExchange[]>('GET', `/exchanges/${this.vhost}`);
      return raw.filter((e) => e.name !== '').map((e) => this.toExchange(e));
    });
    return includeSystem ? all : all.filter((e) => !isSystemExchange(e.name));
  }

  listQueues(): Promise<Queue[]> {
    return this.cache.get('queues', async () => {
      const raw = await this.client.request<MgmtQueue[]>('GET', `/queues/${this.vhost}`);
      return raw.map((q) => this.toQueue(q));
    });
  }

  listBindings(): Promise<Binding[]> {
    return this.cache.get('bindings', async () => {
      const raw = await this.client.request<MgmtBinding[]>('GET', `/bindings/${this.vhost}`);
      return raw.map((b) => ({
        source: b.source,
        destination: b.destination,
        destinationType: b.destination_type,
        routingKey: b.routing_key,
        // Tipos originais preservados (ex.: número num binding de headers); a interface converte para rótulos.
        arguments: b.arguments ?? {},
        propertiesKey: b.properties_key,
      }));
    });
  }

  async listDeadLetterQueues(): Promise<string[]> {
    const policies = await this.listPolicies();
    return policies.filter((p) => p.name.startsWith(DLX_POLICY_PREFIX)).map((p) => p.name.slice(DLX_POLICY_PREFIX.length));
  }

  async listPolicies(): Promise<Policy[]> {
    const raw = await this.client.request<MgmtPolicy[]>('GET', `/policies/${this.vhost}`);
    return raw.map((p) => ({
      name: p.name,
      pattern: p.pattern ?? '',
      applyTo: p['apply-to'] ?? 'all',
      definition: p.definition ?? {},
      priority: p.priority ?? 0,
    }));
  }

  async diagnostics(): Promise<BrokerDiagnostics> {
    // Sem cache: o painel de saúde é aberto sob demanda e deve mostrar o estado do momento.
    const [overview, nodes, connections] = await Promise.all([
      this.client.request<MgmtOverview>('GET', '/overview'),
      unlessForbidden(this.client.request<MgmtNode[]>('GET', '/nodes')),
      unlessForbidden(this.client.request<MgmtConnection[]>('GET', `/vhosts/${this.vhost}/connections`)),
    ]);
    const churn = overview.churn_rates;
    return {
      version: overview.rabbitmq_version,
      nodes: nodes?.map((n) => ({
        name: n.name,
        running: n.running ?? true,
        memUsed: asNumber(n.mem_used),
        memLimit: asNumber(n.mem_limit),
        memAlarm: n.mem_alarm === true,
        diskFree: asNumber(n.disk_free),
        diskFreeLimit: asNumber(n.disk_free_limit),
        diskAlarm: n.disk_free_alarm === true,
        // No Windows o broker pode devolver texto em vez de número: vira `null` (sem dado).
        fdUsed: asNumber(n.fd_used),
        fdTotal: asNumber(n.fd_total),
        socketsUsed: asNumber(n.sockets_used),
        socketsTotal: asNumber(n.sockets_total),
      })) ?? null,
      connections:
        connections?.map((c) => ({
          name: c.name,
          displayName: c.user_provided_name ?? c.client_properties?.connection_name ?? null,
          state: c.state ?? 'unknown',
          channels: c.channels ?? 0,
        })) ?? null,
      churn: churn
        ? {
            connectionsCreated: churn.connection_created_details?.rate ?? 0,
            connectionsClosed: churn.connection_closed_details?.rate ?? 0,
            channelsCreated: churn.channel_created_details?.rate ?? 0,
          }
        : null,
    };
  }

  async exists(kind: ResourceKind, name: string): Promise<boolean> {
    return (await this.policyOf(kind, name)) !== undefined;
  }

  async queuePolicy(name: string): Promise<string | null> {
    return (await this.policyOf('queue', name)) ?? null;
  }

  /** `undefined` = não existe; `null` = existe sem policy. */
  private async policyOf(kind: ResourceKind, name: string): Promise<string | null | undefined> {
    const collection = kind === 'queue' ? 'queues' : 'exchanges';
    try {
      const raw = await this.client.request<{ policy?: string | null }>('GET', `/${collection}/${this.vhost}/${enc(name)}`);
      return raw?.policy || null;
    } catch (error) {
      if (isAppError(error) && error.code === 'NOT_FOUND') return undefined;
      throw error;
    }
  }

  listClientActivity(): Promise<ClientActivity> {
    return this.cache.get('clients', async () => {
      // Sem a tag `monitoring`, o usuário pode não ter acesso: sem aplicações em vez de erro na topologia toda.
      const read = <T>(path: string) => this.client.request<T[]>('GET', path).catch((): T[] => []);
      const [connections, channels, consumers] = await Promise.all([
        read<MgmtConnection>(`/vhosts/${this.vhost}/connections`),
        read<MgmtChannel>(`/vhosts/${this.vhost}/channels`),
        read<MgmtConsumer>(`/consumers/${this.vhost}`),
      ]);
      return {
        connections: connections.map((c) => ({
          name: c.name,
          displayName: c.user_provided_name ?? c.client_properties?.connection_name ?? null,
          product: c.client_properties?.product ?? null,
          host: c.peer_host ?? '?',
          user: c.user ?? '?',
        })),
        channels: channels.map((ch) => ({
          connection: ch.connection_details?.name ?? '',
          publishRate: this.rates.rate(`channel:${ch.name}:publish`, ch.message_stats?.publish),
        })),
        consumers: consumers.map((c) => ({
          connection: c.channel_details?.connection_name ?? '',
          queue: c.queue?.name ?? '',
          prefetch: c.prefetch_count ?? 0,
          ackRequired: c.ack_required ?? true,
        })),
      };
    });
  }

  async overview(): Promise<BrokerOverview> {
    const o = await this.client.request<MgmtOverview>('GET', '/overview');
    return {
      version: o.rabbitmq_version,
      node: o.node,
      totals: {
        messages: o.queue_totals?.messages ?? 0,
        ready: o.queue_totals?.messages_ready ?? 0,
        unacked: o.queue_totals?.messages_unacknowledged ?? 0,
      },
      publishRate: round1(o.message_stats?.publish_details?.rate ?? 0),
      deliverRate: round1(o.message_stats?.deliver_get_details?.rate ?? 0),
    };
  }

  async peekQueue(name: string, count: number): Promise<PeekedMessage[]> {
    const raw = await this.write<MgmtMessage[]>('POST', `/queues/${this.vhost}/${enc(name)}/get`, {
      count,
      ackmode: 'ack_requeue_true',
      encoding: 'auto',
      truncate: PEEK_TRUNCATE_BYTES,
    });
    return raw.map((m) => toPeekedMessage(m));
  }

  // ------------------------------------------------------------------ escrita

  async declareExchange(spec: ExchangeSpec): Promise<void> {
    const args = spec.alternateExchange ? { 'alternate-exchange': spec.alternateExchange } : {};
    await this.write('PUT', `/exchanges/${this.vhost}/${enc(spec.name)}`, {
      type: spec.type,
      durable: spec.durable,
      auto_delete: spec.autoDelete,
      internal: spec.internal,
      arguments: args,
    });
  }

  async deleteExchange(name: string, options: { ifUnused?: boolean } = {}): Promise<void> {
    await this.write('DELETE', `/exchanges/${this.vhost}/${enc(name)}${conditions({ 'if-unused': options.ifUnused })}`);
  }

  async declareQueue(spec: Omit<QueueSpec, 'deadLetter'>): Promise<void> {
    await this.write('PUT', `/queues/${this.vhost}/${enc(spec.name)}`, {
      durable: spec.durable,
      auto_delete: spec.autoDelete,
      arguments: queueArguments(spec),
    });
  }

  async deleteQueue(name: string, options: { ifEmpty?: boolean; ifUnused?: boolean } = {}): Promise<void> {
    const query = conditions({ 'if-empty': options.ifEmpty, 'if-unused': options.ifUnused });
    await this.write('DELETE', `/queues/${this.vhost}/${enc(name)}${query}`);
  }

  async purgeQueue(name: string): Promise<void> {
    await this.write('DELETE', `/queues/${this.vhost}/${enc(name)}/contents`);
  }

  async setDeadLetter(queue: string, spec: DeadLetterSpec): Promise<void> {
    const definition: Record<string, string> = { 'dead-letter-exchange': spec.exchange };
    if (spec.routingKey) definition['dead-letter-routing-key'] = spec.routingKey;
    await this.write('PUT', `/policies/${this.vhost}/${enc(DLX_POLICY_PREFIX + queue)}`, {
      pattern: `^${escapeRegex(queue)}$`,
      definition,
      priority: DLX_POLICY_PRIORITY,
      'apply-to': 'queues',
    });
  }

  async removeDeadLetter(queue: string): Promise<void> {
    await this.write('DELETE', `/policies/${this.vhost}/${enc(DLX_POLICY_PREFIX + queue)}`);
  }

  async bind(spec: BindingSpec): Promise<void> {
    await this.write('POST', `/bindings/${this.vhost}/e/${enc(spec.source)}/${destinationSegment(spec)}/${enc(spec.destination)}`, {
      routing_key: spec.routingKey,
      arguments: spec.arguments,
    });
  }

  async unbind(ref: BindingRef): Promise<void> {
    await this.write(
      'DELETE',
      `/bindings/${this.vhost}/e/${enc(ref.source)}/${destinationSegment(ref)}/${enc(ref.destination)}/${enc(ref.propertiesKey)}`,
    );
  }

  // ------------------------------------------------------------------ mapeamento

  private toExchange(e: MgmtExchange): Exchange {
    return {
      name: e.name,
      type: oneOf(EXCHANGE_TYPES, e.type, 'direct') as ExchangeType,
      // Tipo de plugin: guarda o original (exportação, diff, código gerado e simulação dependem dele).
      ...(isStandardExchangeType(e.type) ? {} : { brokerType: e.type }),
      durable: e.durable,
      autoDelete: e.auto_delete,
      internal: e.internal,
      alternateExchange: asString(e.arguments?.['alternate-exchange']),
      arguments: e.arguments ?? {},
      rateIn: this.rates.rate(`e:${e.name}:in`, e.message_stats?.publish_in),
      rateOut: this.rates.rate(`e:${e.name}:out`, e.message_stats?.publish_out),
    };
  }

  private toQueue(q: MgmtQueue): Queue {
    const args = q.arguments ?? {};
    const policy = q.effective_policy_definition ?? {};
    const ready = q.messages_ready ?? 0;
    const unacked = q.messages_unacknowledged ?? 0;
    const stats = q.message_stats;
    return {
      name: q.name,
      type: oneOf(QUEUE_TYPES, q.type ?? asString(args['x-queue-type']), 'classic') as QueueType,
      state: q.state ?? 'unknown',
      durable: q.durable,
      autoDelete: q.auto_delete,
      exclusive: q.exclusive,
      arguments: args,
      policy: q.policy ?? null,
      deadLetterExchange: asString(args['x-dead-letter-exchange']) ?? asString(policy['dead-letter-exchange']),
      deadLetterRoutingKey: asString(args['x-dead-letter-routing-key']) ?? asString(policy['dead-letter-routing-key']),
      messageTtl: asNumber(args['x-message-ttl']) ?? asNumber(policy['message-ttl']),
      maxLength: asNumber(args['x-max-length']) ?? asNumber(policy['max-length']),
      maxLengthBytes: asNumber(args['x-max-length-bytes']) ?? asNumber(policy['max-length-bytes']),
      ready,
      unacked,
      messages: ready + unacked,
      consumers: q.consumers ?? 0,
      ratePublish: this.rates.rate(`q:${q.name}:pub`, stats?.publish ?? 0),
      rateDeliver: this.rates.rate(`q:${q.name}:del`, stats?.deliver_get ?? 0),
      rateAck: this.rates.rate(`q:${q.name}:ack`, stats?.ack ?? 0),
      rateRedeliver: this.rates.rate(`q:${q.name}:redel`, stats?.redeliver ?? 0),
    };
  }
}

const enc = encodeURIComponent;

/**
 * Leitura que exige a tag `monitoring`: sem permissão (401/403) vira `null`, para o painel
 * mostrar o que dá e avisar do resto. Outras falhas (broker fora do ar) continuam sendo erro.
 */
async function unlessForbidden<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (isAppError(error) && (error.code === 'FORBIDDEN' || error.detail.key === 'management.unauthorized')) return null;
    throw error;
  }
}
const destinationSegment = (b: Pick<BindingSpec, 'destinationType'>) => (b.destinationType === 'exchange' ? 'e' : 'q');

function toPeekedMessage(m: MgmtMessage): PeekedMessage {
  const encoding = m.payload_encoding === 'base64' ? 'base64' : 'string';
  const p = m.properties ?? {};
  // Tamanho do que veio (em bytes, como `payload_bytes`): base64 é decodificado para comparar.
  const received = Buffer.byteLength(m.payload ?? '', encoding === 'base64' ? 'base64' : 'utf8');
  const payloadBytes = m.payload_bytes ?? received;
  return {
    payload: m.payload ?? '',
    payloadEncoding: encoding,
    payloadBytes,
    truncated: payloadBytes > received,
    routingKey: m.routing_key,
    exchange: m.exchange,
    redelivered: m.redelivered,
    headers: p.headers ?? {},
    deaths: readDeaths(p.headers),
    properties: {
      contentType: asString(p.content_type),
      deliveryMode: asNumber(p.delivery_mode),
      priority: asNumber(p.priority),
      messageId: asString(p.message_id),
      correlationId: asString(p.correlation_id),
      timestamp: asNumber(p.timestamp),
      type: asString(p.type),
      appId: asString(p.app_id),
      expiration: asString(p.expiration),
    },
  };
}

function oneOf<T extends string>(allowed: readonly T[], value: string | null | undefined, fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function queueArguments(spec: Omit<QueueSpec, 'deadLetter'>): Record<string, unknown> {
  const args: Record<string, unknown> = { 'x-queue-type': spec.type };
  if (spec.messageTtl !== null) args['x-message-ttl'] = spec.messageTtl;
  if (spec.maxLength !== null) args['x-max-length'] = spec.maxLength;
  if (spec.overflow) args['x-overflow'] = spec.overflow;
  if (spec.maxPriority !== null) args['x-max-priority'] = spec.maxPriority;
  if (spec.deliveryLimit !== null) args['x-delivery-limit'] = spec.deliveryLimit;
  if (spec.singleActiveConsumer) args['x-single-active-consumer'] = true;
  if (spec.expires !== null) args['x-expires'] = spec.expires;
  return args;
}
