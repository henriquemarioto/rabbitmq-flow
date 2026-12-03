import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import type { ScenarioSummary } from '@/shared/contracts';
import type { BrokerReset } from '../broker/broker-reset';
import type { Scenario } from './catalog';
import { ScenarioBuilder, type ScenarioServices } from './scenario-builder';

export class ScenarioService {
  private readonly builder: ScenarioBuilder;

  constructor(
    private readonly scenarios: readonly Scenario[],
    private readonly services: ScenarioServices,
    private readonly brokerReset: BrokerReset,
  ) {
    this.builder = new ScenarioBuilder(services);
  }

  list(): ScenarioSummary[] {
    return this.scenarios.map(({ key, title, description }) => ({ key, title, description }));
  }

  /** Limpa o que o app criou e monta o cenário; por padrão já inicia consumers e producers. */
  async load(key: string, { start = true } = {}): Promise<void> {
    const scenario = this.scenarios.find((s) => s.key === key);
    if (!scenario) throw AppError.notFound(msg('scenario.notFound'));
    await this.reset();
    await scenario.build(this.builder);
    if (start) await this.startAll();
  }

  /**
   * Para a simulação, esquece producers/consumers/layout e apaga do broker apenas
   * as filas/exchanges criadas por este app.
   */
  async reset(): Promise<void> {
    const { producers, consumers, layout } = this.services;
    this.brokerReset.assertAllowed();
    producers.stopAll();
    await consumers.stopAll();
    producers.list().forEach((p) => producers.delete(p.id));
    await Promise.all(consumers.list().map((c) => consumers.delete(c.id)));
    layout.clear();
    await this.brokerReset.execute();
  }

  private async startAll(): Promise<void> {
    const { producers, consumers } = this.services;
    for (const c of consumers.list()) await consumers.start(c.id).catch(() => undefined);
    for (const p of producers.list()) producers.start(p.id);
  }
}
