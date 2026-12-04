import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import type { ScenarioSummary } from '@/shared/contracts';
import type { BrokerReset } from '../broker/broker-reset';
import type { Scenario } from './catalog';
import { ScenarioBuilder } from './scenario-builder';
import { ScenarioInstaller, type InstalledScenario, type ResourceLookup, type ScenarioServices } from './scenario-installer';

export class ScenarioService {
  private readonly installer: ScenarioInstaller;

  constructor(
    private readonly scenarios: readonly Scenario[],
    private readonly services: ScenarioServices,
    private readonly brokerReset: BrokerReset,
    exists: ResourceLookup,
  ) {
    this.installer = new ScenarioInstaller(services, exists);
  }

  list(): ScenarioSummary[] {
    return this.scenarios.map(({ key, title, description }) => ({ key, title, description }));
  }

  /**
   * Adiciona o cenário ao que já existe, sem apagar nada: os nomes ganham um número no fim
   * (`orders-1`, `orders-2`…) e os nós vão para baixo do canvas. Por padrão já inicia
   * os consumers e producers criados por ele (os demais ficam como estão).
   */
  async load(key: string, { start = true } = {}): Promise<InstalledScenario> {
    const scenario = this.scenarios.find((s) => s.key === key);
    if (!scenario) throw AppError.notFound(msg('scenario.notFound'));
    this.brokerReset.assertAllowed();
    const builder = new ScenarioBuilder();
    scenario.build(builder);
    const installed = await this.installer.install(builder.steps);
    if (start) await this.start(installed);
    return installed;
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

  private async start({ producers: producerIds, consumers: consumerIds }: InstalledScenario): Promise<void> {
    const { producers, consumers } = this.services;
    for (const id of consumerIds) await consumers.start(id).catch(() => undefined);
    for (const id of producerIds) producers.start(id);
  }
}
