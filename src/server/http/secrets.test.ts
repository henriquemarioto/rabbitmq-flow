import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionService } from '@/application/connections/connection-service';
import { JsonAuditLog } from '@/infrastructure/audit/json-audit-log';
import { FakeActive, FakeProbe, MemoryAppState, MemoryVault } from '@/test/connection-fakes';
import { SESSION_ROLE_HEADER, SESSION_USER_HEADER } from './request-guard';

vi.mock('server-only', () => ({}));

/**
 * Regressão de higiene de segredos: a senha de uma conexão salva nunca aparece em respostas,
 * auditoria, logs nem mensagens de erro, em nenhum caminho (listar, testar, falhar).
 */
const SECRET = 'S3cr3t!pw';

const output: string[] = [];
const probe = new FakeProbe();
const service = new ConnectionService({
  vault: new MemoryVault(),
  envConnection: null,
  globalAccess: { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] },
  appState: new MemoryAppState(),
  probe,
  ids: { next: () => 'c1' },
  clock: { now: () => new Date('2026-01-01T00:00:00.000Z') },
  allowManagement: true,
  active: new FakeActive(),
  deleteState: () => undefined,
});
const container = {
  config: { auth: null },
  ready: Promise.resolve(),
  active: { current: () => null },
  connections: service,
  audit: new JsonAuditLog(null, (line) => output.push(line)),
};
vi.mock('../container', () => ({ getContainer: () => container }));

const connectionsRoute = await import('@/app/api/connections/route');
const testRoute = await import('@/app/api/connections/test/route');
const vhostsRoute = await import('@/app/api/connections/vhosts/route');

const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', [SESSION_USER_HEADER]: 'alice', [SESSION_ROLE_HEADER]: 'admin' },
  });
const get = (path: string) => new Request(`http://localhost${path}`, { headers: { [SESSION_USER_HEADER]: 'alice', [SESSION_ROLE_HEADER]: 'admin' } });

beforeEach(() => {
  output.length = 0;
  for (const method of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void output.push(args.map(String).join(' ')));
  }
});

afterEach(() => vi.restoreAllMocks());

describe('segredos de conexão', () => {
  it('nunca aparecem em respostas, auditoria, logs ou erros', async () => {
    const bodies: string[] = [];
    const created = await connectionsRoute.POST(
      post('/api/connections', { name: 'Orders', host: 'h', port: 5672, username: 'u', password: SECRET, managementUrl: 'http://h:15672' }),
    );
    expect(created.status).toBe(200);
    bodies.push(await created.text());

    const listed = await connectionsRoute.GET(get('/api/connections'));
    bodies.push(await listed.text());
    expect(JSON.parse(bodies[1] ?? '{}')).toMatchObject({ connections: [{ id: 'c1', hasPassword: true }] });

    // Probe que falha com a senha no texto (como o amqplib faz às vezes).
    probe.amqp = () => ({ ok: false, failure: 'unknown', detail: `Handshake failed for amqp://u:${SECRET}@h:5672/ (${SECRET})`, latencyMs: 1 });
    const tested = await testRoute.POST(post('/api/connections/test', { id: 'c1' }));
    expect(tested.status).toBe(200);
    bodies.push(await tested.text());

    // Erro inesperado (500) com a URL completa na mensagem.
    probe.listVhosts = async () => {
      throw new Error(`connect failed amqp://u:${SECRET}@h:5672/`);
    };
    const failed = await vhostsRoute.POST(post('/api/connections/vhosts', { id: 'c1' }));
    expect(failed.status).toBe(500);
    bodies.push(await failed.text());

    // Validação (400) com a senha no corpo.
    const invalid = await testRoute.POST(post('/api/connections/test', { host: 'a@b', password: SECRET }));
    expect(invalid.status).toBe(400);
    bodies.push(await invalid.text());

    const everything = [...bodies, ...output].join('\n');
    expect(output.some((line) => line.includes('"type":"audit"'))).toBe(true);
    expect(everything).not.toContain(SECRET);
  });
});
