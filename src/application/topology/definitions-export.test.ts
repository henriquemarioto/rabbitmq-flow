import { describe, expect, it } from 'vitest';
import { bindingOf, exchangeOf, policyOf, queueOf } from '@/test/broker-builders';
import { FakeBrokerAdmin } from '@/test/fake-broker-admin';
import { DefinitionsExport } from './definitions-export';

function admin() {
  const fake = new FakeBrokerAdmin();
  fake.policyList.push(policyOf('app.dlx'), policyOf('secret.dlx'));
  Object.assign(fake, {
    listQueues: async () => [queueOf('app.q'), queueOf('secret.q')],
    listExchanges: async () => [exchangeOf('app.in'), exchangeOf('secret.in')],
    listBindings: async () => [bindingOf('app.in', 'app.q'), bindingOf('app.in', 'secret.q'), bindingOf('secret.in', 'app.q'), bindingOf('', 'app.q')],
  });
  return fake;
}

describe('DefinitionsExport', () => {
  it('exporta o vhost no formato do RabbitMQ', async () => {
    const d = await new DefinitionsExport(admin(), 'orders', []).read();
    expect(d.rabbit_version).toBe('4');
    expect(d.queues.map((q) => [q.name, q.vhost])).toEqual([
      ['app.q', 'orders'],
      ['secret.q', 'orders'],
    ]);
    expect(d.bindings).toHaveLength(3);
  });

  it('respeita VISIBLE_RESOURCES em todos os recursos (inclusive bindings e policies)', async () => {
    const d = await new DefinitionsExport(admin(), 'orders', ['app.*']).read();
    expect(JSON.stringify(d)).not.toContain('secret');
    expect(d.bindings.map((b) => `${b.source}->${b.destination}`)).toEqual(['app.in->app.q']);
    expect(d.policies.map((p) => p.name)).toEqual(['app.dlx']);
  });
});
