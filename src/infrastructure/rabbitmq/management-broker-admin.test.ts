import { describe, expect, it } from 'vitest';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import { CounterRateTracker } from './counter-rate-tracker';
import { ManagementBrokerAdmin } from './management-broker-admin';
import type { ManagementClient } from './management-client';

/** Cliente falso: responde por caminho e registra as chamadas. */
function stubClient(responses: Record<string, unknown>) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const client = {
    vhost: '%2F',
    request: async (method: string, path: string, body?: unknown) => {
      calls.push({ method, path, body });
      return responses[path];
    },
  } as unknown as ManagementClient;
  return { client, calls };
}

describe('ManagementBrokerAdmin (mapeamento)', () => {
  it('bindings mantêm os tipos originais dos argumentos', async () => {
    const { client } = stubClient({
      '/bindings/%2F': [
        { source: 'h', destination: 'q', destination_type: 'queue', routing_key: '', arguments: { 'x-match': 'all', version: 2, flag: true }, properties_key: 'pk' },
        { source: 'd', destination: 'q', destination_type: 'queue', routing_key: 'k', properties_key: 'k' },
      ],
    });
    const bindings = await new ManagementBrokerAdmin(client, new CounterRateTracker()).listBindings();
    expect(bindings[0]?.arguments).toEqual({ 'x-match': 'all', version: 2, flag: true });
    expect(bindings[1]?.arguments).toEqual({});
  });

  it('exchanges trazem os argumentos crus', async () => {
    const { client } = stubClient({
      '/exchanges/%2F': [{ name: 'e', type: 'topic', durable: true, auto_delete: false, internal: false, arguments: { 'alternate-exchange': 'ae', 'x-custom': 3 } }],
    });
    const [exchange] = await new ManagementBrokerAdmin(client, new CounterRateTracker()).listExchanges();
    expect(exchange).toMatchObject({ name: 'e', alternateExchange: 'ae', arguments: { 'alternate-exchange': 'ae', 'x-custom': 3 } });
  });

  it('tipo de plugin: aproxima `type` e guarda o original em brokerType', async () => {
    const { client } = stubClient({
      '/exchanges/%2F': [
        { name: 'd', type: 'x-delayed-message', durable: true, auto_delete: false, internal: false, arguments: { 'x-delayed-type': 'topic' } },
        { name: 't', type: 'topic', durable: true, auto_delete: false, internal: false },
      ],
    });
    const [delayed, topic] = await new ManagementBrokerAdmin(client, new CounterRateTracker()).listExchanges();
    expect(delayed).toMatchObject({ type: 'direct', brokerType: 'x-delayed-message' });
    expect(topic?.brokerType).toBeUndefined();
  });

  it('espiar mapeia codificação, tamanho, corte e propriedades', async () => {
    const { client, calls } = stubClient({
      '/queues/%2F/q/get': [
        {
          payload: 'abc',
          payload_encoding: 'string',
          payload_bytes: 9000,
          routing_key: 'rk',
          exchange: 'ex',
          redelivered: true,
          properties: { headers: { a: 1 }, content_type: 'application/json', delivery_mode: 2, priority: 3, message_id: 'm1', timestamp: 1700000000 },
        },
        { payload: 'AAEC', payload_encoding: 'base64', payload_bytes: 3, routing_key: '', exchange: '', redelivered: false },
        { payload: 'olá', payload_encoding: 'string', payload_bytes: 4, routing_key: '', exchange: '', redelivered: false },
      ],
    });
    const [cut, binary, accented] = await new ManagementBrokerAdmin(client, new CounterRateTracker()).peekQueue('q', 3);
    expect(calls[0]?.body).toMatchObject({ count: 3, ackmode: 'ack_requeue_true', truncate: 5000 });
    expect(cut).toMatchObject({
      payloadEncoding: 'string',
      payloadBytes: 9000,
      truncated: true,
      headers: { a: 1 },
      properties: { contentType: 'application/json', deliveryMode: 2, priority: 3, messageId: 'm1', timestamp: 1700000000, correlationId: null, appId: null },
    });
    expect(binary).toMatchObject({ payloadEncoding: 'base64', payloadBytes: 3, truncated: false });
    // Tamanho comparado em bytes UTF-8 (não em caracteres).
    expect(accented?.truncated).toBe(false);
  });
});

describe('ManagementBrokerAdmin (saúde)', () => {
  const overview = {
    rabbitmq_version: '3.13.7',
    node: 'rabbit@a',
    churn_rates: { connection_created_details: { rate: 12.5 }, connection_closed_details: { rate: 1 }, channel_created_details: { rate: 3 } },
  };

  it('mapeia nós (campos ausentes ou não numéricos viram null), conexões e churn', async () => {
    const { client } = stubClient({
      '/overview': overview,
      '/nodes': [{ name: 'rabbit@a', running: true, mem_used: 5, mem_limit: 10, mem_alarm: true, disk_free_alarm: false, fd_used: 'install_handle_from_sysinternals', fd_total: 1024 }],
      '/vhosts/%2F/connections': [{ name: '1.2.3.4:5 -> 6', user_provided_name: 'billing', state: 'blocked', channels: 7 }],
      '/policies/%2F': [{ name: 'ha', pattern: '.*', 'apply-to': 'queues', definition: { 'ha-mode': 'all' }, priority: 1 }],
    });
    const admin = new ManagementBrokerAdmin(client, new CounterRateTracker());
    const d = await admin.diagnostics();
    expect(d.version).toBe('3.13.7');
    expect(d.nodes?.[0]).toMatchObject({ name: 'rabbit@a', memAlarm: true, diskAlarm: false, fdUsed: null, fdTotal: 1024, socketsUsed: null });
    expect(d.connections).toEqual([{ name: '1.2.3.4:5 -> 6', displayName: 'billing', state: 'blocked', channels: 7 }]);
    expect(d.churn).toEqual({ connectionsCreated: 12.5, connectionsClosed: 1, channelsCreated: 3 });
    expect(await admin.listPolicies()).toEqual([{ name: 'ha', pattern: '.*', applyTo: 'queues', definition: { 'ha-mode': 'all' }, priority: 1 }]);
  });

  it('sem a tag monitoring (401/403 em /nodes) os nós vêm null; outras falhas continuam erro', async () => {
    const failing = (error: Error) =>
      ({
        vhost: '%2F',
        request: async (_method: string, path: string) => {
          if (path === '/nodes') throw error;
          return path === '/overview' ? { rabbitmq_version: '4.1.0', node: 'n' } : [];
        },
      }) as unknown as ManagementClient;
    for (const error of [AppError.forbidden(msg('management.forbidden', { reason: 'x' })), AppError.upstream(msg('management.unauthorized'))]) {
      const d = await new ManagementBrokerAdmin(failing(error), new CounterRateTracker()).diagnostics();
      expect(d.nodes).toBeNull();
      expect(d.connections).toEqual([]);
      expect(d.churn).toBeNull();
    }
    const down = new ManagementBrokerAdmin(failing(AppError.upstream(msg('management.unavailable'))), new CounterRateTracker());
    await expect(down.diagnostics()).rejects.toMatchObject({ code: 'UPSTREAM' });
  });
});
