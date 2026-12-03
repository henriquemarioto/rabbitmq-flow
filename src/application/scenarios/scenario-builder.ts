import type { BindingSpec, ExchangeSpec, QueueSpec } from '@/domain/broker';
import { gridPosition, type NodeKind } from '@/domain/layout';
import type { ConsumerSettings, ProducerSettings } from '@/domain/simulation';
import type { BindingService } from '../broker/binding-service';
import type { ExchangeService } from '../broker/exchange-service';
import { defaultQueueSpec, type QueueService } from '../broker/queue-service';
import type { LayoutService } from '../layout/layout-service';
import type { ConsumerService } from '../simulation/consumer-service';
import type { ProducerService } from '../simulation/producer-service';


export interface ScenarioServices {
  exchanges: ExchangeService;
  queues: QueueService;
  bindings: BindingService;
  producers: ProducerService;
  consumers: ConsumerService;
  layout: LayoutService;
}

type ExchangeInput = Pick<ExchangeSpec, 'name' | 'type'> & Partial<ExchangeSpec>;
type QueueInput = { name: string } & Partial<Omit<QueueSpec, 'deadLetter'>> & { deadLetterExchange?: string };
type BindingInput = Pick<BindingSpec, 'source' | 'destination'> & Partial<BindingSpec>;

/** DSL enxuta para montar cenários: cria o recurso e já o posiciona no canvas (coluna × linha). */
export class ScenarioBuilder {
  constructor(private readonly services: ScenarioServices) {}

  async exchange(input: ExchangeInput, row: number, column: NodeKind = 'exchange'): Promise<void> {
    await this.services.exchanges.create({ durable: true, autoDelete: false, internal: false, alternateExchange: null, ...input });
    this.services.layout.place('exchange', input.name, gridPosition(column, row));
  }

  async queue({ deadLetterExchange, ...input }: QueueInput, row: number, column: NodeKind = 'queue'): Promise<void> {
    const deadLetter = deadLetterExchange ? { exchange: deadLetterExchange, routingKey: null } : null;
    await this.services.queues.create(defaultQueueSpec(input.name, { ...input, deadLetter }));
    this.services.layout.place('queue', input.name, gridPosition(column, row));
  }

  async bind(input: BindingInput): Promise<void> {
    await this.services.bindings.create({ destinationType: 'queue', routingKey: '', arguments: {}, ...input });
  }

  producer(input: Partial<ProducerSettings>, row: number): void {
    const producer = this.services.producers.create(input);
    this.services.layout.place('producer', producer.id, gridPosition('producer', row));
  }

  consumer(input: Partial<ConsumerSettings>, row: number): void {
    const consumer = this.services.consumers.create(input);
    this.services.layout.place('consumer', consumer.id, gridPosition('consumer', row));
  }
}
