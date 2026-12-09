import { describe, expect, it } from 'vitest';
import { bindingOf, exchangeOf, policyOf, queueOf } from '@/test/broker-builders';
import { FakeBrokerAdmin } from '@/test/fake-broker-admin';
import { HealthService } from './health-service';

const clock = { now: () => new Date('2026-01-01T10:00:00.000Z') };

function admin() {
  const fake = new FakeBrokerAdmin();
  fake.diag = { version: '4.1.0', nodes: null, connections: [], churn: null };
  fake.policyList.push(policyOf('app.ha', { definition: { 'ha-mode': 'all' } }), policyOf('secret.ha', { definition: { 'ha-mode': 'all' } }));
  Object.assign(fake, {
    listQueues: async () => [queueOf('app.q', { messages: 3 }), queueOf('secret.q', { messages: 9 })],
    listExchanges: async () => [exchangeOf('app.lonely'), exchangeOf('secret.lonely')],
    listBindings: async () => [bindingOf('secret.lonely', 'app.q')],
  });
  return fake;
}

describe('HealthService', () => {
  it('monta o relatório com data, versão, permissões e verificações', async () => {
    const report = await new HealthService(admin(), [], clock).report();
    expect(report.generatedAt).toBe('2026-01-01T10:00:00.000Z');
    expect(report.version).toBe('4.1.0');
    expect(report.permissions).toEqual({ nodes: false, connections: true });
    expect(report.checks.find((c) => c.id === 'permissionsLimited')).toBeDefined();
    expect(report.checks.find((c) => c.id === 'queuesNoConsumers')?.subjects).toEqual(['app.q', 'secret.q']);
  });

  it('nunca cita (nem conta) recursos fora de VISIBLE_RESOURCES', async () => {
    const report = await new HealthService(admin(), ['app.*'], clock).report();
    expect(JSON.stringify(report)).not.toContain('secret');
    expect(report.checks.find((c) => c.id === 'queuesNoConsumers')).toMatchObject({ subjects: ['app.q'], total: 1 });
    // O binding de uma exchange oculta não conta: a exchange visível continua "sem bindings".
    expect(report.checks.find((c) => c.id === 'exchangesNoBindings')?.subjects).toEqual(['app.lonely']);
    expect(report.checks.find((c) => c.id === 'classicMirroring')?.subjects).toEqual(['app.ha']);
  });

  it('exchange visível ligada só a filas ocultas não é "sem bindings" (e o nome oculto não aparece)', async () => {
    const fake = admin();
    Object.assign(fake, {
      listExchanges: async () => [exchangeOf('app.fanout'), exchangeOf('app.lonely')],
      listBindings: async () => [bindingOf('app.fanout', 'secret.q')],
    });
    const report = await new HealthService(fake, ['app.*'], clock).report();
    expect(report.checks.find((c) => c.id === 'exchangesNoBindings')).toMatchObject({ subjects: ['app.lonely'], total: 1 });
    expect(JSON.stringify(report)).not.toContain('secret');
  });
});
