import type { BindingSpec, ExchangeSpec, QueueSpec } from '@/domain/broker';
import type { NodeKind } from '@/domain/layout';
import type { ConsumerSettings, ProducerSettings } from '@/domain/simulation';

export type ExchangeInput = Pick<ExchangeSpec, 'name' | 'type'> & Partial<ExchangeSpec>;
export type QueueInput = { name: string } & Partial<Omit<QueueSpec, 'deadLetter'>> & { deadLetterExchange?: string };
export type BindingInput = Pick<BindingSpec, 'source' | 'destination'> & Partial<BindingSpec>;

/** Um passo do cenário. `row` é a linha da grade relativa ao topo do cenário. */
export type ScenarioStep =
  | { kind: 'exchange'; input: ExchangeInput; row: number; column: NodeKind }
  | { kind: 'queue'; input: QueueInput; row: number; column: NodeKind }
  | { kind: 'binding'; input: BindingInput }
  | { kind: 'producer'; input: Partial<ProducerSettings>; row: number }
  | { kind: 'consumer'; input: Partial<ConsumerSettings>; row: number };

/**
 * DSL enxuta para descrever cenários: só registra os passos (recurso + posição na grade).
 * Quem aplica é o `ScenarioInstaller`, que numera os nomes e posiciona abaixo do que já existe.
 */
export class ScenarioBuilder {
  private readonly recorded: ScenarioStep[] = [];

  get steps(): readonly ScenarioStep[] {
    return this.recorded;
  }

  exchange(input: ExchangeInput, row: number, column: NodeKind = 'exchange'): void {
    this.recorded.push({ kind: 'exchange', input, row, column });
  }

  queue(input: QueueInput, row: number, column: NodeKind = 'queue'): void {
    this.recorded.push({ kind: 'queue', input, row, column });
  }

  bind(input: BindingInput): void {
    this.recorded.push({ kind: 'binding', input });
  }

  producer(input: Partial<ProducerSettings>, row: number): void {
    this.recorded.push({ kind: 'producer', input, row });
  }

  consumer(input: Partial<ConsumerSettings>, row: number): void {
    this.recorded.push({ kind: 'consumer', input, row });
  }
}
