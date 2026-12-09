import { AppError, errorMessage, isConnectionClosed } from '@/domain/shared/errors';
import { msg, type Message } from '@/i18n';
import { applyConsumerPatch, createConsumer, type Consumer, type ConsumerPatch, type ConsumerSettings, type Randomness } from '@/domain/simulation';
import type { ConsumerView } from '@/shared/contracts';
import type { AccessGuard } from '../access/access-guard';
import type { ConsumerRepository, EventLog, IdGenerator, MessageBus, Scheduler } from '../ports';
import { ConsumerWorker } from './consumer-worker';

export interface ConsumerServiceDeps {
  repository: ConsumerRepository;
  bus: MessageBus;
  guard: AccessGuard;
  scheduler: Scheduler;
  events: EventLog;
  ids: IdGenerator;
  random: Randomness;
}

/** Mensagens entregues e ainda sem ack, por fila. */
export interface InflightTracker {
  inflightByQueue(): Record<string, number>;
}

/** Casos de uso dos consumers simulados. */
export class ConsumerService implements InflightTracker {
  private readonly workers = new Map<string, ConsumerWorker>();

  constructor(private readonly deps: ConsumerServiceDeps) {}

  list(): ConsumerView[] {
    return this.deps.repository.list().map((c) => ({ ...c, active: this.workers.has(c.id) }));
  }

  create(input: Partial<ConsumerSettings>): Consumer {
    if (input.queue) this.assertCanConsume(input.queue);
    const consumer = createConsumer(this.deps.ids.next(), input);
    this.deps.repository.save(consumer);
    return consumer;
  }

  async update(id: string, patch: ConsumerPatch): Promise<Consumer> {
    if (patch.queue) this.assertCanConsume(patch.queue);
    const { consumer, needsRestart } = applyConsumerPatch(this.get(id), patch);
    this.deps.repository.save(consumer);
    if (needsRestart && this.workers.has(id)) {
      await this.closeWorker(id);
      if (consumer.queue) await this.start(id);
      else this.setRunning(id, false);
    }
    return this.get(id);
  }

  async delete(id: string): Promise<void> {
    await this.closeWorker(id);
    this.deps.repository.delete(id);
  }

  async start(id: string): Promise<void> {
    const consumer = this.get(id);
    if (!consumer.queue) throw AppError.precondition(msg('consumer.notConnected'));
    if (this.workers.has(id)) return;
    this.assertCanConsume(consumer.queue);

    const worker = new ConsumerWorker(id, consumer.queue, this.deps);
    this.workers.set(id, worker);
    try {
      const subscription = await this.deps.bus.consume(
        consumer.queue,
        { prefetch: consumer.prefetch, autoAck: consumer.autoAck, tag: `demo.${consumer.name}.${id}` },
        {
          onMessage: (delivery) => worker.handle(delivery),
          onCancel: () => this.handleCancel(id),
          onError: (error) => this.deps.events.record({ type: 'error', source: consumer.name, message: errorMessage(error) }),
        },
      );
      // Suspenso (sessão descartada) enquanto a inscrição abria: fecha sem mudar a intenção.
      if (this.workers.get(id) !== worker) {
        await subscription.close().catch(() => undefined);
        return;
      }
      worker.attach(subscription);
    } catch (error) {
      if (this.workers.get(id) === worker) this.workers.delete(id);
      // Conexão fechada de propósito: `running` continua valendo para a próxima ativação.
      if (isConnectionClosed(error)) throw error;
      this.setRunning(id, false);
      throw AppError.precondition(errorMessage(error));
    }
    this.setRunning(id, true);
    const key = consumer.autoAck ? 'event.consumerStartedAutoAck' : 'event.consumerStarted';
    this.log(consumer.name, msg(key, { queue: consumer.queue, prefetch: consumer.prefetch }));
  }

  async stop(id: string): Promise<void> {
    const wasActive = this.workers.has(id);
    await this.closeWorker(id);
    const consumer = this.setRunning(id, false);
    if (consumer && wasActive) this.log(consumer.name, msg('event.consumerStopped'));
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.workers.keys()].map((id) => this.stop(id)));
  }

  /**
   * Fecha as inscrições sem mudar `running` (troca de conexão): a intenção é preservada
   * e `resume()` os reinicia quando a conexão for ativada de novo.
   */
  async suspendAll(): Promise<void> {
    const workers = [...this.workers.values()];
    this.workers.clear();
    await Promise.all(workers.map((worker) => worker.close()));
  }

  /** Desconecta o consumer da fila (parando o consumo). */
  async detach(id: string): Promise<void> {
    await this.stop(id);
    await this.update(id, { queue: null });
  }

  /** Reinicia os consumers que deveriam estar ativos (boot e reconexão). */
  async resume(): Promise<void> {
    const pending = this.deps.repository.list().filter((c) => c.running && !this.workers.has(c.id));
    await Promise.all(
      pending.map((c) =>
        this.start(c.id).catch((error: unknown) => {
          if (!isConnectionClosed(error)) this.deps.events.record({ type: 'error', source: c.name, message: errorMessage(error) });
        }),
      ),
    );
  }

  /** A conexão caiu: os canais morreram junto, mas a intenção (`running`) é preservada. */
  forgetWorkers(): void {
    this.workers.clear();
  }

  inflightByQueue(): Record<string, number> {
    const result: Record<string, number> = {};
    for (const worker of this.workers.values()) result[worker.queue] = (result[worker.queue] ?? 0) + worker.inflight;
    return result;
  }

  /** Consumir remove mensagens da fila (ack/nack sem requeue): exige permissão de alteração. */
  private assertCanConsume(queue: string): void {
    this.deps.guard.assertCanModify('queue', queue);
  }

  private handleCancel(id: string): void {
    const worker = this.workers.get(id);
    this.workers.delete(id);
    void worker?.close();
    const consumer = this.setRunning(id, false);
    if (consumer) {
      this.deps.events.record({ type: 'error', source: consumer.name, message: msg('event.consumerCancelled', { queue: consumer.queue ?? '' }) });
    }
  }

  private async closeWorker(id: string): Promise<void> {
    const worker = this.workers.get(id);
    this.workers.delete(id);
    await worker?.close();
  }

  private setRunning(id: string, running: boolean): Consumer | undefined {
    const consumer = this.deps.repository.find(id);
    if (!consumer) return undefined;
    const next = { ...consumer, running };
    this.deps.repository.save(next);
    return next;
  }

  private get(id: string): Consumer {
    const consumer = this.deps.repository.find(id);
    if (!consumer) throw AppError.notFound(msg('consumer.notFound'));
    return consumer;
  }

  private log(source: string, message: Message): void {
    this.deps.events.record({ type: 'info', source, message });
  }
}
