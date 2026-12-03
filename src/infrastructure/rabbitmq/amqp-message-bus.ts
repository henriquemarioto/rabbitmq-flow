import crypto from 'node:crypto';
import amqp, { type Channel, type ChannelModel, type ConfirmChannel, type ConsumeMessage, type Options } from 'amqplib';
import type {
  ConsumeOptions,
  Delivery,
  LiveQueueStats,
  MessageBus,
  MessageBusListener,
  Subscription,
  SubscriptionHandlers,
} from '@/application/ports';
import { readDeaths, type OutgoingMessage } from '@/domain/broker';
import { previewPayload } from '@/domain/events/app-event';

const RETRY_DELAY_MS = 2000;
const RECONNECT_DELAY_MS = 2000;
/** Header que identifica o producer de origem (usado no log de mensagens devolvidas). */
export const SOURCE_HEADER = 'x-demo-producer';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const noopListener: MessageBusListener = { onConnectionLost() {}, onReconnected() {}, onReturned() {} };

/** Implementação do `MessageBus` sobre amqplib, com reconexão automática. */
export class AmqpMessageBus implements MessageBus {
  private connection: ChannelModel | null = null;
  private connecting: Promise<ChannelModel> | null = null;
  private listener: MessageBusListener = noopListener;
  private publishChannel: Promise<ConfirmChannel> | null = null;
  private inspectChannel: Promise<Channel> | null = null;
  private closing = false;

  constructor(private readonly options: { url: string; redactedUrl: string; connectionName: string }) {}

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

  // ------------------------------------------------------------------ conexão

  private ensureConnection(): Promise<ChannelModel> {
    if (this.connection) return Promise.resolve(this.connection);
    this.connecting ??= this.connectWithRetry().finally(() => (this.connecting = null));
    return this.connecting;
  }

  private async connectWithRetry(): Promise<ChannelModel> {
    for (let attempt = 0; ; attempt++) {
      try {
        const connection = await amqp.connect(this.options.url, { clientProperties: { connection_name: this.options.connectionName } });
        connection.on('error', (error: Error) => console.error('AMQP connection error', error.message));
        connection.on('close', () => this.handleConnectionClosed());
        this.connection = connection;
        console.info(`AMQP connected to ${this.options.redactedUrl}`);
        return connection;
      } catch (error) {
        if (attempt % 5 === 0) console.info(`Waiting for RabbitMQ at ${this.options.redactedUrl} (${(error as Error).message})...`);
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  /** Fecha a conexão sem reconectar (desligamento do processo). */
  async close(): Promise<void> {
    this.closing = true;
    await this.connection?.close().catch(() => undefined);
  }

  private handleConnectionClosed(): void {
    if (this.closing) return;
    this.connection = null;
    this.publishChannel = null;
    this.inspectChannel = null;
    this.listener.onConnectionLost();
    setTimeout(() => {
      void this.ensureConnection().then(() => this.listener.onReconnected());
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
