import { AppError, errorMessage, isConnectionClosed } from '@/domain/shared/errors';
import { msg, type Message } from '@/i18n';
import {
  applyProducerPatch,
  createProducer,
  nextMessage,
  targetsQueue,
  type Producer,
  type ProducerPatch,
  type ProducerSettings,
  type Randomness,
} from '@/domain/simulation';
import type { ProducerView } from '@/shared/contracts';
import type { AccessGuard } from '../access/access-guard';
import type { QueueDeletionListener } from '../broker/queue-service';
import type { Cancel, Clock, EventLog, IdGenerator, ProducerRepository, Scheduler } from '../ports';
import type { MessagePublisher } from './message-publisher';

export const MAX_BURST = 1000;

export interface ProducerServiceDeps {
  repository: ProducerRepository;
  publisher: MessagePublisher;
  guard: AccessGuard;
  scheduler: Scheduler;
  events: EventLog;
  ids: IdGenerator;
  clock: Clock;
  random: Randomness;
}

/** Casos de uso dos producers simulados: CRUD, publicação avulsa e modo contínuo. */
export class ProducerService implements QueueDeletionListener {
  private readonly tickers = new Map<string, Cancel>();

  constructor(private readonly deps: ProducerServiceDeps) {}

  list(): ProducerView[] {
    return this.deps.repository.list().map((p) => ({ ...p, running: this.isRunning(p.id) }));
  }

  create(input: Partial<ProducerSettings>): Producer {
    this.assertTarget(input.target);
    const producer = createProducer(this.deps.ids.next(), input);
    this.deps.repository.save(producer);
    return producer;
  }

  update(id: string, patch: ProducerPatch): Producer {
    const current = this.get(id);
    if (patch.target) this.assertTarget(patch.target);
    const updated = applyProducerPatch(current, patch);
    this.deps.repository.save(updated);
    if (updated.rate !== current.rate && this.isRunning(id)) this.restartTicker(updated);
    return updated;
  }

  delete(id: string): void {
    this.stop(id);
    this.deps.repository.delete(id);
  }

  async publish(id: string, count: number): Promise<void> {
    const total = Math.min(Math.max(1, Math.trunc(count)), MAX_BURST);
    for (let i = 0; i < total; i++) await this.publishNext(id);
  }

  start(id: string): void {
    const producer = this.get(id);
    if (this.isRunning(id)) return;
    if (!producer.target) throw AppError.precondition(msg('producer.notConnected'));
    this.assertTarget(producer.target);
    this.startTicker(producer);
    this.deps.repository.save({ ...producer, autoStart: true });
    this.log(producer.name, msg('event.producerStarted', { rate: producer.rate }));
  }

  stop(id: string): void {
    const cancel = this.tickers.get(id);
    if (!cancel) return;
    cancel();
    this.tickers.delete(id);
    const producer = this.deps.repository.find(id);
    if (!producer) return;
    this.deps.repository.save({ ...producer, autoStart: false });
    this.log(producer.name, msg('event.producerStopped'));
  }

  stopAll(): void {
    [...this.tickers.keys()].forEach((id) => this.stop(id));
  }

  /**
   * Para os tickers sem registrar a parada (troca de conexão): `autoStart` continua `true`,
   * então `resume()` os retoma quando a conexão for ativada de novo.
   */
  suspendAll(): void {
    for (const cancel of this.tickers.values()) cancel();
    this.tickers.clear();
  }

  /** Retoma os producers que estavam em modo contínuo (boot). */
  resume(): void {
    for (const producer of this.deps.repository.list()) {
      if (!producer.autoStart || !producer.target || this.isRunning(producer.id)) continue;
      try {
        this.assertTarget(producer.target);
        this.startTicker(producer);
      } catch (error) {
        this.deps.events.record({ type: 'error', source: producer.name, message: msg('event.producerNotResumed', { reason: errorMessage(error) }) });
      }
    }
  }

  onQueueDeleted(queue: string): void {
    for (const producer of this.deps.repository.list()) {
      if (targetsQueue(producer, queue)) {
        this.stop(producer.id);
        this.deps.repository.save({ ...producer, target: null, autoStart: false });
      }
    }
  }

  private async publishNext(id: string): Promise<void> {
    const producer = this.get(id);
    const message = nextMessage(producer, { now: this.deps.clock.now(), random: this.deps.random });
    await this.deps.publisher.publish(message, producer.name);
    const latest = this.deps.repository.find(id);
    if (latest) this.deps.repository.save({ ...latest, published: latest.published + 1 });
  }

  private startTicker(producer: Producer): void {
    const cancel = this.deps.scheduler.every(1000 / producer.rate, () => {
      this.publishNext(producer.id).catch((error: unknown) => {
        // Conexão fechada de propósito: só para o ticker, sem gravar `autoStart: false`.
        if (isConnectionClosed(error)) {
          this.tickers.get(producer.id)?.();
          this.tickers.delete(producer.id);
          return;
        }
        this.deps.events.record({ type: 'error', source: producer.name, message: msg('event.publishFailed', { reason: errorMessage(error) }) });
        this.stop(producer.id);
      });
    });
    this.tickers.set(producer.id, cancel);
  }

  private restartTicker(producer: Producer): void {
    this.tickers.get(producer.id)?.();
    this.startTicker(producer);
  }

  private assertTarget(target: Producer['target'] | undefined): void {
    if (!target) return;
    if (target.type === 'queue') this.deps.guard.assertCanModify('queue', target.name);
    else this.deps.guard.assertCanModify('exchange', target.name);
  }

  private isRunning(id: string): boolean {
    return this.tickers.has(id);
  }

  private get(id: string): Producer {
    const producer = this.deps.repository.find(id);
    if (!producer) throw AppError.notFound(msg('producer.notFound'));
    return producer;
  }

  private log(source: string, message: Message): void {
    this.deps.events.record({ type: 'info', source, message });
  }
}
