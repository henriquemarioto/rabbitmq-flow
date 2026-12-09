import { describe, expect, it, vi } from 'vitest';
import { ConnectionService } from '@/application/connections/connection-service';
import type { ConnectionProfile } from '@/domain/connections';
import { JsonAuditLog } from '@/infrastructure/audit/json-audit-log';
import { connectionCreateSchema } from '@/shared/api/schemas';
import type { ConnectionsPage } from '@/shared/contracts';
import { FakeActive, FakeProbe, MemoryAppState, MemoryVault } from '@/test/connection-fakes';
import { SESSION_ROLE_HEADER, SESSION_USER_HEADER } from './request-guard';

vi.mock('server-only', () => ({}));

/**
 * Regressão: o leitor não ativa nem edita conexões, então GET /api/connections não pode
 * entregar a ele endereço, usuário, Management URL nem dados de TLS de nenhuma conexão.
 */
const envProfile: ConnectionProfile = {
  id: 'env',
  name: 'Environment (.env)',
  environment: 'dev',
  source: 'env',
  createdAt: new Date(0).toISOString(),
  scheme: 'amqp',
  host: 'env-broker.internal',
  port: 5672,
  vhost: '/',
  username: 'env-user',
  managementUrl: 'http://env-broker.internal:15672',
  tls: { caPem: null, skipVerify: false },
  settings: { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] },
};

const service = new ConnectionService({
  vault: new MemoryVault(),
  envConnection: { profile: envProfile, secret: { password: 'env-pass' } },
  globalAccess: { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] },
  appState: new MemoryAppState(),
  probe: new FakeProbe(),
  ids: { next: () => 'c1' },
  clock: { now: () => new Date('2026-01-01T00:00:00.000Z') },
  allowManagement: true,
  active: new FakeActive(),
  deleteState: () => undefined,
});
service.create(connectionCreateSchema.parse({
  name: 'Prod orders',
  environment: 'prod',
  scheme: 'amqps',
  host: 'prod-broker.internal',
  port: 5671,
  vhost: 'orders',
  username: 'prod-user',
  password: 'prod-pass',
  managementUrl: 'https://prod-broker.internal:15671',
  tls: { caPem: '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----', skipVerify: true },
  settings: { readOnly: true, allowUnmanagedWrites: false, protectedPatterns: [] },
}));

const container = {
  config: { auth: { users: [] } },
  ready: Promise.resolve(),
  active: { current: () => null },
  connections: service,
  audit: new JsonAuditLog(null, () => undefined),
};
vi.mock('../container', () => ({ getContainer: () => container }));

const connectionsRoute = await import('@/app/api/connections/route');

const get = (role: 'admin' | 'viewer') =>
  new Request('http://localhost/api/connections', { headers: { [SESSION_USER_HEADER]: role, [SESSION_ROLE_HEADER]: role } });

describe('GET /api/connections', () => {
  it('leitor recebe endpoint null em todas as conexões, sem endereço nem usuário no corpo', async () => {
    const response = await connectionsRoute.GET(get('viewer'));
    expect(response.status).toBe(200);
    const text = await response.text();
    const page = JSON.parse(text) as ConnectionsPage;
    expect(page.connections.map((c) => [c.id, c.endpoint])).toEqual([
      ['env', null],
      ['c1', null],
    ]);
    for (const leaked of ['broker.internal', 'env-user', 'prod-user', 'BEGIN CERTIFICATE', 'env-pass', 'prod-pass']) {
      expect(text, leaked).not.toContain(leaked);
    }
    expect(text).not.toMatch(/"host"|"username"|"managementUrl"|"hasCa"|"skipVerify"|"caPem"/);
  });

  it('administrador recebe o endpoint (sem o PEM da CA)', async () => {
    const response = await connectionsRoute.GET(get('admin'));
    expect(response.status).toBe(200);
    const text = await response.text();
    const page = JSON.parse(text) as ConnectionsPage;
    expect(page.connections.map((c) => c.endpoint?.host)).toEqual(['env-broker.internal', 'prod-broker.internal']);
    expect(page.connections[1]?.endpoint).toMatchObject({ username: 'prod-user', tls: { hasCa: true, skipVerify: true } });
    expect(text).not.toContain('BEGIN CERTIFICATE');
    expect(text).not.toContain('prod-pass');
  });
});
