import type { ResourceKind } from '@/domain/access';
import { gridPosition, ROW_HEIGHT, type Layout } from '@/domain/layout';
import type { BindingService } from '../broker/binding-service';
import type { ExchangeService } from '../broker/exchange-service';
import { defaultQueueSpec, type QueueService } from '../broker/queue-service';
import type { LayoutService } from '../layout/layout-service';
import type { ConsumerService } from '../simulation/consumer-service';
import type { ProducerService } from '../simulation/producer-service';
import type { ScenarioStep } from './scenario-builder';

export interface ScenarioServices {
  exchanges: ExchangeService;
  queues: QueueService;
  bindings: BindingService;
  producers: ProducerService;
  consumers: ConsumerService;
  layout: LayoutService;
}

/** Diz se já existe (no broker ou no registro do app) uma fila/exchange com esse nome. */
export type ResourceLookup = (kind: ResourceKind, name: string) => Promise<boolean>;

export interface InstalledScenario {
  /** Número que foi acrescentado ao fim de todos os nomes do cenário (`orders-2`). */
  instance: number;
  producers: string[];
  consumers: string[];
}

/** Limite de segurança na busca por um número livre. */
const MAX_INSTANCES = 1000;

export const numberedName = (name: string, instance: number): string => `${name}-${instance}`;

/** Linha da grade logo abaixo do nó mais baixo do layout salvo (0 se o canvas está vazio). */
export function nextFreeRow(layout: Layout): number {
  const ys = Object.values(layout).map((p) => p.y);
  return ys.length ? Math.max(...ys) / ROW_HEIGHT + 1 : 0;
}

/**
 * Aplica um cenário sem mexer no que já existe: todos os nomes ganham o mesmo número no fim
 * (o menor que não colide com nada) e os nós são posicionados abaixo do layout atual.
 */
export class ScenarioInstaller {
  constructor(
    private readonly services: ScenarioServices,
    private readonly exists: ResourceLookup,
  ) {}

  async install(steps: readonly ScenarioStep[]): Promise<InstalledScenario> {
    const { exchanges, queues, bindings, producers, consumers, layout } = this.services;
    const instance = await this.freeInstance(steps);
    const own = ownNames(steps);
    const ref = (kind: keyof typeof own, name: string) => (own[kind].has(name) ? numberedName(name, instance) : name);
    const rename = (name: string) => numberedName(name, instance);
    const top = nextFreeRow(layout.get());
    const created: InstalledScenario = { instance, producers: [], consumers: [] };

    for (const step of steps) {
      switch (step.kind) {
        case 'exchange': {
          const { name, alternateExchange, ...rest } = step.input;
          const alternate = alternateExchange ? ref('exchange', alternateExchange) : null;
          await exchanges.create({ durable: true, autoDelete: false, internal: false, ...rest, alternateExchange: alternate, name: rename(name) });
          layout.place('exchange', rename(name), gridPosition(step.column, top + step.row));
          break;
        }
        case 'queue': {
          const { name, deadLetterExchange, ...rest } = step.input;
          const deadLetter = deadLetterExchange ? { exchange: ref('exchange', deadLetterExchange), routingKey: null } : null;
          await queues.create(defaultQueueSpec(rename(name), { ...rest, deadLetter }));
          layout.place('queue', rename(name), gridPosition(step.column, top + step.row));
          break;
        }
        case 'binding': {
          const destinationType = step.input.destinationType ?? 'queue';
          await bindings.create({
            routingKey: '',
            arguments: {},
            ...step.input,
            destinationType,
            source: ref('exchange', step.input.source),
            destination: ref(destinationType, step.input.destination),
          });
          break;
        }
        case 'producer': {
          const { name, target, ...rest } = step.input;
          const producer = producers.create({
            ...rest,
            ...(name !== undefined && { name: rename(name) }),
            ...(target && { target: { ...target, name: ref(target.type, target.name) } }),
          });
          layout.place('producer', producer.id, gridPosition('producer', top + step.row));
          created.producers.push(producer.id);
          break;
        }
        case 'consumer': {
          const { name, queue, ...rest } = step.input;
          const consumer = consumers.create({
            ...rest,
            ...(name !== undefined && { name: rename(name) }),
            ...(queue && { queue: ref('queue', queue) }),
          });
          layout.place('consumer', consumer.id, gridPosition('consumer', top + step.row));
          created.consumers.push(consumer.id);
          break;
        }
      }
    }
    return created;
  }

  /** Menor número (a partir de 1) com o qual nenhum nome do cenário já está em uso. */
  private async freeInstance(steps: readonly ScenarioStep[]): Promise<number> {
    const own = ownNames(steps);
    const usedProducers = new Set(this.services.producers.list().map((p) => p.name));
    const usedConsumers = new Set(this.services.consumers.list().map((c) => c.name));
    for (let instance = 1; instance <= MAX_INSTANCES; instance++) {
      const n = (name: string) => numberedName(name, instance);
      if ([...own.producer].some((name) => usedProducers.has(n(name)))) continue;
      if ([...own.consumer].some((name) => usedConsumers.has(n(name)))) continue;
      const taken = await Promise.all([
        ...[...own.exchange].map((name) => this.exists('exchange', n(name))),
        ...[...own.queue].map((name) => this.exists('queue', n(name))),
      ]);
      if (!taken.includes(true)) return instance;
    }
    throw new Error(`no free scenario instance below ${MAX_INSTANCES}`);
  }
}

/** Nomes declarados pelo próprio cenário (referências a recursos de fora ficam como estão). */
function ownNames(steps: readonly ScenarioStep[]) {
  const names = { exchange: new Set<string>(), queue: new Set<string>(), producer: new Set<string>(), consumer: new Set<string>() };
  for (const step of steps) {
    if (step.kind === 'binding') continue;
    if (step.input.name) names[step.kind].add(step.input.name);
  }
  return names;
}
