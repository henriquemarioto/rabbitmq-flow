import { describe, expect, it } from 'vitest';
import { bindingOf, exchangeOf, policyOf, queueOf } from '@/test/broker-builders';
import { evaluateHealth, MAX_HEALTH_SUBJECTS, type BrokerDiagnostics, type HealthCheck, type HealthInput, type NodeDiagnostics } from './health';

const node = (overrides: Partial<NodeDiagnostics> = {}): NodeDiagnostics => ({
  name: 'rabbit@a',
  running: true,
  memUsed: 1,
  memLimit: 10,
  memAlarm: false,
  diskFree: 100,
  diskFreeLimit: 10,
  diskAlarm: false,
  fdUsed: 10,
  fdTotal: 100,
  socketsUsed: null,
  socketsTotal: null,
  ...overrides,
});

const diagnostics = (overrides: Partial<BrokerDiagnostics> = {}): BrokerDiagnostics => ({
  version: '4.1.0',
  nodes: [node()],
  connections: [],
  churn: { connectionsCreated: 0, connectionsClosed: 0, channelsCreated: 0 },
  ...overrides,
});

const evaluate = (overrides: Partial<HealthInput> = {}) =>
  evaluateHealth({ diagnostics: diagnostics(), queues: [], exchanges: [], bindings: [], policies: [], ...overrides });
const check = (checks: HealthCheck[], id: HealthCheck['id']) => checks.find((c) => c.id === id);

describe('evaluateHealth', () => {
  it('broker saudável: tudo ok, só a versão como informação', () => {
    const checks = evaluate();
    expect(checks.filter((c) => c.severity !== 'ok').map((c) => c.id)).toEqual(['version']);
    expect(check(checks, 'version')?.params).toEqual({ version: '4.1.0' });
    expect(check(checks, 'permissionsLimited')).toBeUndefined();
    // Sem dados de sockets (RabbitMQ 4.x), a verificação é omitida.
    expect(check(checks, 'socketUsage')).toBeUndefined();
  });

  it('alarmes de memória e disco são críticos e citam os nós', () => {
    const checks = evaluate({ diagnostics: diagnostics({ nodes: [node({ memAlarm: true }), node({ name: 'rabbit@b', diskAlarm: true })] }) });
    expect(check(checks, 'memAlarm')).toMatchObject({ severity: 'critical', subjects: ['rabbit@a'] });
    expect(check(checks, 'diskAlarm')).toMatchObject({ severity: 'critical', subjects: ['rabbit@b'] });
    expect(checks[0]?.severity).toBe('critical');
  });

  it('uso de file descriptors e sockets: atenção acima de 80 %, crítico acima de 90 %', () => {
    const at = (used: number) => check(evaluate({ diagnostics: diagnostics({ nodes: [node({ fdUsed: used, socketsUsed: used, socketsTotal: 100 })] }) }), 'fdUsage');
    expect(at(80)).toMatchObject({ severity: 'ok', subjects: [], params: { percent: 80 } });
    expect(at(81)).toMatchObject({ severity: 'warning', subjects: ['rabbit@a'] });
    expect(at(95)).toMatchObject({ severity: 'critical', params: { percent: 95 } });
    const sockets = check(evaluate({ diagnostics: diagnostics({ nodes: [node({ socketsUsed: 91, socketsTotal: 100 })] }) }), 'socketUsage');
    expect(sockets?.severity).toBe('critical');
  });

  it('conexões bloqueadas são críticas; canais por conexão acima de 100 e 500', () => {
    const conn = (name: string, channels: number, state = 'running') => ({ name, displayName: null, state, channels });
    const checks = evaluate({ diagnostics: diagnostics({ connections: [conn('c1', 101), conn('c2', 3, 'blocked'), conn('c3', 2, 'blocking')] }) });
    expect(check(checks, 'blockedConnections')).toMatchObject({ severity: 'critical', subjects: ['c2', 'c3'], params: { count: 2 } });
    expect(check(checks, 'channelLeak')).toMatchObject({ severity: 'warning', subjects: ['c1 (101)'], params: { max: 101 } });
    const leak = check(evaluate({ diagnostics: diagnostics({ connections: [{ name: 'x', displayName: 'billing', state: 'running', channels: 501 }] }) }), 'channelLeak');
    expect(leak).toMatchObject({ severity: 'critical', subjects: ['billing (501)'] });
  });

  it('churn de conexões acima de 10/s é atenção', () => {
    const churn = (rate: number) => check(evaluate({ diagnostics: diagnostics({ churn: { connectionsCreated: rate, connectionsClosed: 0, channelsCreated: 0 } }) }), 'connectionChurn');
    expect(churn(10)?.severity).toBe('ok');
    expect(churn(12.34)).toMatchObject({ severity: 'warning', params: { rate: 12.3 } });
    expect(check(evaluate({ diagnostics: diagnostics({ churn: null }) }), 'connectionChurn')).toBeUndefined();
  });

  it('sem permissão para nós e conexões: verificações puladas e aviso de permissões', () => {
    const checks = evaluate({ diagnostics: diagnostics({ nodes: null, connections: null }) });
    for (const id of ['memAlarm', 'diskAlarm', 'fdUsage', 'blockedConnections', 'channelLeak'] as const) expect(check(checks, id)).toBeUndefined();
    expect(check(checks, 'permissionsLimited')?.severity).toBe('info');
  });

  it('filas: com mensagens e sem consumers, sem limite e sem DLX (exclusivas e DLQs ficam de fora)', () => {
    const queues = [
      queueOf('orders', { messages: 5, consumers: 0, deadLetterExchange: 'orders.dlx' }),
      queueOf('orders.dlq', { messages: 2, maxLength: 1000 }),
      queueOf('bounded', { arguments: { 'x-max-length-bytes': 1024 }, consumers: 1 }),
      queueOf('reply', { exclusive: true, messages: 3 }),
      // TTL de mensagem e max-length-bytes vindo de policy também limitam (mesmo critério do diagnóstico).
      queueOf('ttl', { messageTtl: 60_000, consumers: 1, deadLetterExchange: 'x' }),
      queueOf('policy-bytes', { maxLengthBytes: 1_000_000, consumers: 1, deadLetterExchange: 'x' }),
    ];
    const checks = evaluate({ queues, exchanges: [exchangeOf('orders.dlx')], bindings: [bindingOf('orders.dlx', 'orders.dlq')] });
    expect(check(checks, 'queuesNoConsumers')).toMatchObject({ severity: 'warning', subjects: ['orders', 'orders.dlq'], params: { count: 2 } });
    expect(check(checks, 'unboundedQueues')).toMatchObject({ severity: 'info', subjects: ['orders'] });
    expect(check(checks, 'queuesNoDlx')).toMatchObject({ severity: 'info', subjects: ['bounded'] });
  });

  it('exchanges sem bindings (fora as do sistema e as com alternate exchange)', () => {
    const exchanges = [exchangeOf('amq.direct'), exchangeOf('lonely'), exchangeOf('with-ae', { alternateExchange: 'ae' }), exchangeOf('used')];
    const checks = evaluate({ exchanges, bindings: [bindingOf('used', 'q')] });
    expect(check(checks, 'exchangesNoBindings')).toMatchObject({ severity: 'warning', subjects: ['lonely'], params: { count: 1 } });
  });

  it('policies com ha-mode (espelhamento removido no 4.x) são atenção', () => {
    const checks = evaluate({ policies: [policyOf('ha-all', { definition: { 'ha-mode': 'all' } }), policyOf('ttl', { definition: { 'message-ttl': 1 } })] });
    expect(check(checks, 'classicMirroring')).toMatchObject({ severity: 'warning', subjects: ['ha-all'] });
  });

  it('ordena por gravidade e limita a lista de afetados, mantendo o total', () => {
    const queues = Array.from({ length: 30 }, (_, i) => queueOf(`q${i}`, { messages: 1 }));
    const checks = evaluate({ queues, diagnostics: diagnostics({ nodes: [node({ memAlarm: true })] }) });
    const ranks = checks.map((c) => ['critical', 'warning', 'info', 'ok'].indexOf(c.severity));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    const stuck = check(checks, 'queuesNoConsumers');
    expect(stuck?.subjects).toHaveLength(MAX_HEALTH_SUBJECTS);
    expect(stuck?.total).toBe(30);
  });
});
