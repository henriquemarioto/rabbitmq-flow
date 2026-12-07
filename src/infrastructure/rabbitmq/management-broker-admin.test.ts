import { describe, expect, it } from 'vitest';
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
});
