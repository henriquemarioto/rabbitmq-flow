import crypto from 'node:crypto';
import amqp, { type Channel, type ChannelModel, type ConfirmChannel, type ConsumeMessage, type GetMessage, type Options } from 'amqplib';
import type {
  ConsumeOptions,
  Delivery,
  LiveQueueStats,
  MessageBus,
  MoveOptions,
  MessageBusListener,
  Subscription,
  SubscriptionHandlers,
} from '@/application/ports';
import { MOVED_FROM_HEADER, readDeaths, type MoveResult, type OutgoingMessage } from '@/domain/broker';
import { redactCredentials } from '@/domain/connections';
import { previewPayload } from '@/domain/events/app-event';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';

const RETRY_DELAY_MS = 2000;
const RECONNECT_DELAY_MS = 2000;
/** Header que identifica o producer de origem (usado no log de mensagens devolvidas). */
export const SOURCE_HEADER = 'x-demo-producer';

/** Espera `ms`, ou menos se o sinal for abortado (o barramento foi fechado). */
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
const closedError = () => AppError.precondition(msg('connection.closed'));
const noopListener: MessageBusListener = { onConnectionLost() {}, onReconnected() {}, onReturned() {} };

/** Opções de socket repassadas ao amqplib (TLS e tempo limite da conexão). */
export interface AmqpSocketOptions {
  ca?: string[];
  rejectUnauthorized?: boolean;
  servername?: string;
  timeout?: number;
}

export interface AmqpMessageBusOptions {
  url: string;
  /** URL sem senha: a única forma da URL que vai para os logs. */
  redactedUrl: string;
  connectionName: string;
  socketOptions?: AmqpSocketOptions;
}

/** Implementação do `MessageBus` sobre amqplib, com reconexão automática. */
export class AmqpMessageBus implements MessageBus {
  private connection: ChannelModel | null = null;
  private connecting: Promise<ChannelModel> | null = null;
  private listener: MessageBusListener = noopListener;
  private publishChannel: Promise<ConfirmChannel> | null = null;
  private inspectChannel: Promise<Channel> | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private closing = false;
  /** Abortado em `close()`: interrompe a espera entre tentativas e uma tentativa em andamento. */
  private readonly closed = new AbortController();

  constructor(private readonly options: AmqpMessageBusOptions) {}

  isConnected(): boolean {
    return this.connection !== null;
  }

  async connect(listener: MessageBusListener): Promise<void> {
    this.listener = listener;
    await this.ensureConnection();
  }

  async publish(message: OutgoingMessage, source: string): Promise<void> {
    const channel = await this.getPublishChannel();
    const options: Options.Publish = {
      persistent: message.persistent,
      mandatory: true,
      contentType: 'application/json',
      timestamp: Math.floor(Date.now() / 1000),
      messageId: crypto.randomUUID(),
      headers: { ...message.headers, [SOURCE_HEADER]: source },
    };
    if (message.priority !== null) options.priority = message.priority;
    if (message.expiration !== null) options.expiration = String(message.expiration);

    await new Promise<void>((resolve, reject) => {
      channel.publish(message.exchange, message.routingKey, Buffer.from(message.payload), options, (error) =>
        error ? reject(error) : resolve(),
      );
    });
  }

  async consume(queue: string, options: ConsumeOptions, handlers: SubscriptionHandlers): Promise<Subscription> {
    const connection = await this.ensureConnection();
    const channel = await connection.createChannel();
    const subscription = new AmqpSubscription(channel);
    let channelError: Error | null = null;
    channel.on('error', (error: Error) => {
      channelError = error;
      handlers.onError(error);
    });

    try {
      await channel.prefetch(Math.max(0, options.prefetch));
      await channel.consume(
        queue,
        (msg) => {
          if (msg === null) return handlers.onCancel();
          handlers.onMessage(toDelivery(channel, msg));
        },
        { noAck: options.autoAck, consumerTag: options.tag },
      );
    } catch (error) {
      await subscription.close();
      throw channelError ?? error;
    }
    return subscription;
  }

  async inspectQueues(names: readonly string[]): Promise<Record<string, LiveQueueStats>> {
    if (!this.connection || names.length === 0) return {};
    try {
      const channel = await this.getInspectChannel();
      const results = await Promise.all(
        names.map((name) =>
          channel
            .checkQueue(name)
            .then((r) => [name, { ready: r.messageCount, consumers: r.consumerCount }] as const)
            .catch(() => null),
        ),
      );
      return Object.fromEntries(results.filter((r) => r !== null));
    } catch {
      this.inspectChannel = null;
      return {};
    }
  }

  async moveMessages(source: string, options: MoveOptions): Promise<MoveResult> {
    const connection = await this.ensureConnection();
    // Canal próprio: os `return` de mensagens sem rota precisam ser associados a esta operação.
    const channel = await connection.createConfirmChannel();
    let channelError: Error | null = null;
    channel.on('error', (error: Error) => (channelError = error));
    // Uma publicação por vez (aguardando o confirm): um `return` sempre se refere à mensagem atual.
    let wasReturned = false;
    channel.on('return', () => (wasReturned = true));

    const result: MoveResult = { moved: 0, skipped: 0, returned: 0 };
    // Mensagens que ficam na origem: devolvidas só no fim, senão o próximo get as leria de novo.
    const keep: GetMessage[] = [];
    try {
      for (let i = 0; i < options.max; i++) {
        const msg = await channel.get(source, { noAck: false });
        if (msg === false) break;
        const destination = options.destination({ deaths: readDeaths(msg.properties.headers) });
        if (!destination) {
          keep.push(msg);
          result.skipped++;
          continue;
        }
        wasReturned = false;
        // O broker envia o basic.return antes do confirm: ao confirmar, já sabemos se voltou.
        await new Promise<void>((resolve, reject) => {
          channel.publish('', destination, msg.content, movedProperties(msg, source), (error) => (error ? reject(error) : resolve()));
        });
        if (wasReturned) {
          keep.push(msg);
          result.returned++;
          continue;
        }
        channel.ack(msg);
        result.moved++;
      }
    } catch (error) {
      throw channelError ?? error;
    } finally {
      for (const msg of keep) {
        try {
          channel.nack(msg, false, true);
        } catch {
          // canal fechado: o broker já devolveu as mensagens sem ack à origem
        }
      }
      await channel.close().catch(() => undefined);
    }
    return result;
  }

  // ------------------------------------------------------------------ conexão

  private ensureConnection(): Promise<ChannelModel> {
    if (this.connection) return Promise.resolve(this.connection);
    this.connecting ??= this.connectWithRetry().finally(() => (this.connecting = null));
    return this.connecting;
  }

  private async connectWithRetry(): Promise<ChannelModel> {
    for (let attempt = 0; ; attempt++) {
      // Fechado (troca de conexão ou desligamento): para de tentar em vez de reconectar para sempre.
      if (this.closing) throw closedError();
      try {
        const connection = await this.connectOnce();
        connection.on('error', (error: Error) => console.error('AMQP connection error', redactCredentials(error.message)));
        connection.on('close', () => this.handleConnectionClosed());
        this.connection = connection;
        console.info(`AMQP connected to ${this.options.redactedUrl}`);
        return connection;
      } catch (error) {
        if (this.closing) throw closedError();
        if (attempt % 5 === 0) console.info(`Waiting for RabbitMQ at ${this.options.redactedUrl} (${redactCredentials((error as Error).message)})...`);
        await sleep(RETRY_DELAY_MS, this.closed.signal);
      }
    }
  }

  /** Uma tentativa de conexão, abandonada se o barramento for fechado no meio dela. */
  private async connectOnce(): Promise<ChannelModel> {
    const attempt = amqp.connect(this.options.url, { clientProperties: { connection_name: this.options.connectionName }, ...this.options.socketOptions });
    let onAbort: () => void = () => undefined;
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(closedError());
      this.closed.signal.addEventListener('abort', onAbort, { once: true });
    });
    aborted.catch(() => undefined);
    try {
      const connection = await Promise.race([attempt, aborted]);
      if (this.closing) {
        await connection.close().catch(() => undefined);
        throw closedError();
      }
      return connection;
    } catch (error) {
      // A tentativa pode terminar depois do fechamento: a conexão aberta tarde é fechada em seguida.
      if (this.closing) void attempt.then((late) => late.close()).catch(() => undefined);
      throw error;
    } finally {
      this.closed.signal.removeEventListener('abort', onAbort);
    }
  }

  /**
   * Fecha a conexão sem reconectar (troca de conexão ou desligamento do processo).
   * Cancela a reconexão agendada e faz a conexão pendente falhar logo, em vez de ficar tentando.
   */
  async close(): Promise<void> {
    this.closing = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.closed.abort();
    const pending = this.connecting;
    const connection = this.connection;
    this.connection = null;
    this.publishChannel = null;
    this.inspectChannel = null;
    await Promise.all([pending?.catch(() => undefined), connection?.close().catch(() => undefined)]);
  }

  private handleConnectionClosed(): void {
    if (this.closing) return;
    this.connection = null;
    this.publishChannel = null;
    this.inspectChannel = null;
    this.listener.onConnectionLost();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureConnection()
        .then(() => this.listener.onReconnected())
        .catch(() => undefined);
    }, RECONNECT_DELAY_MS);
  }

  // ------------------------------------------------------------------ canais compartilhados

  private getPublishChannel(): Promise<ConfirmChannel> {
    this.publishChannel ??= this.openPublishChannel().catch((error) => {
      this.publishChannel = null;
      throw error;
    });
    return this.publishChannel;
  }

  private async openPublishChannel(): Promise<ConfirmChannel> {
    const connection = await this.ensureConnection();
    const channel = await connection.createConfirmChannel();
    channel.on('error', (error: Error) => console.error('AMQP publish channel error', error.message));
    channel.on('close', () => (this.publishChannel = null));
    channel.on('return', (msg: ConsumeMessage) => {
      this.listener.onReturned({
        source: String(msg.properties.headers?.[SOURCE_HEADER] ?? 'publisher'),
        exchange: msg.fields.exchange,
        routingKey: msg.fields.routingKey,
        payload: previewPayload(msg.content.toString()),
      });
    });
    return channel;
  }

  private getInspectChannel(): Promise<Channel> {
    this.inspectChannel ??= (async () => {
      const connection = await this.ensureConnection();
      const channel = await connection.createChannel();
      // checkQueue em fila inexistente fecha o canal: recria sob demanda.
      channel.on('error', () => undefined);
      channel.on('close', () => (this.inspectChannel = null));
      return channel;
    })();
    return this.inspectChannel;
  }
}

class AmqpSubscription implements Subscription {
  private open = true;

  constructor(private readonly channel: Channel) {
    channel.on('close', () => (this.open = false));
  }

  get isOpen(): boolean {
    return this.open;
  }

  async close(): Promise<void> {
    if (!this.open) return;
    this.open = false;
    await this.channel.close().catch(() => undefined);
  }
}

function toDelivery(channel: Channel, msg: ConsumeMessage): Delivery {
  const headers = (msg.properties.headers ?? {}) as Record<string, unknown>;
  return {
    payload: msg.content.toString(),
    exchange: msg.fields.exchange,
    routingKey: msg.fields.routingKey,
    redelivered: msg.fields.redelivered,
    headers,
    deaths: readDeaths(headers),
    ack: () => channel.ack(msg),
    nack: (requeue) => channel.nack(msg, false, requeue),
  };
}

/**
 * Propriedades da mensagem movida: preserva as originais (headers, id, tipo, prioridade...),
 * descarta `expiration` (senão a mensagem expiraria de novo) e marca a origem.
 */
function movedProperties(msg: GetMessage, source: string): Options.Publish {
  const p = msg.properties;
  const defined = <T>(value: T | undefined | null) => (value === undefined || value === null ? undefined : value);
  return {
    mandatory: true,
    persistent: p.deliveryMode === 2,
    contentType: defined(p.contentType),
    contentEncoding: defined(p.contentEncoding),
    priority: defined(p.priority),
    correlationId: defined(p.correlationId),
    replyTo: defined(p.replyTo),
    messageId: defined(p.messageId),
    timestamp: defined(p.timestamp),
    type: defined(p.type),
    appId: defined(p.appId),
    userId: undefined, // o broker valida user-id contra o usuário da conexão
    headers: { ...(p.headers ?? {}), [MOVED_FROM_HEADER]: source },
  };
}

