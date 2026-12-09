import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditEntry } from '@/application/ports';
import { AppError } from '@/domain/shared/errors';
import { raw } from '@/i18n';
import { SESSION_ROLE_HEADER, SESSION_USER_HEADER } from './request-guard';

vi.mock('server-only', () => ({}));

const audit: AuditEntry[] = [];
let readOnly = false;
const session = {
  id: 'c1',
  vhost: 'orders',
  connection: { epoch: 'e1' },
  lifecycle: { start: async () => undefined },
  guard: {
    assertWritable: () => {
      if (readOnly) throw AppError.forbidden(raw('read-only'));
    },
  },
};
let active: typeof session | null = session;
const container = {
  config: { auth: { admin: { username: 'a', password: 'b' }, viewer: null } },
  ready: Promise.resolve(),
  active: { current: () => active },
  audit: { record: (entry: AuditEntry) => audit.push(entry) },
};
vi.mock('../container', () => ({ getContainer: () => container }));

const { appRoute, route } = await import('./route-handler');

const VIEWING = { 'X-Connection-Id': 'c1', 'X-Connection-Vhost': 'orders', 'X-Connection-Session': 'e1' };
/** Header anti-CSRF que a interface manda em toda requisição. */
const CSRF = { 'X-Requested-With': 'rabbitmq-flow' };

/** Por padrão a requisição diz estar vendo a conexão ativa (`c1`, vhost `orders`, sessão `e1`), como a interface faz. */
const request = (method: string, path: string, role?: string, connection: Record<string, string> = VIEWING, extra: Record<string, string> = CSRF) =>
  new Request(`http://localhost${path}`, {
    method,
    headers: { ...(role ? { [SESSION_USER_HEADER]: role === 'admin' ? 'alice' : 'bob', [SESSION_ROLE_HEADER]: role } : {}), ...connection, ...extra },
  });

beforeEach(() => {
  audit.length = 0;
  readOnly = false;
  active = session;
});

describe('route()', () => {
  it('admin escreve e a ação é auditada (sem query string)', async () => {
    const handler = vi.fn(() => ({ done: true }));
    const response = await route(handler)(request('DELETE', '/api/queues/orders%20x?confirm=orders%20x', 'admin'));
    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
    expect(audit).toEqual([
      expect.objectContaining({ user: 'alice', role: 'admin', method: 'DELETE', path: '/api/queues/orders x', outcome: 'ok', status: 200, connection: 'c1', vhost: 'orders' }),
    ]);
  });

  it('leitor é barrado em escritas, inclusive nas permitidas em READ_ONLY', async () => {
    const handler = vi.fn(() => ({}));
    expect((await route(handler)(request('POST', '/api/queues', 'viewer'))).status).toBe(403);
    expect((await route(handler, { allowInReadOnly: true })(request('PUT', '/api/layout', 'viewer'))).status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
    expect(audit.map((e) => [e.user, e.outcome, e.status])).toEqual([
      ['bob', 'denied', 403],
      ['bob', 'denied', 403],
    ]);
  });

  it('leitor lê normalmente e leituras não são auditadas', async () => {
    const response = await route(() => ({ ok: 1 }))(request('GET', '/api/topology', 'viewer'));
    expect(response.status).toBe(200);
    expect(audit).toHaveLength(0);
  });

  it('GET marcado como escrita (espiar) segue as regras de escrita', async () => {
    const peek = route(() => [], { writes: true });
    expect((await peek(request('GET', '/api/queues/q/messages', 'viewer'))).status).toBe(403);
    expect((await peek(request('GET', '/api/queues/q/messages', 'admin'))).status).toBe(200);
    expect(audit.map((e) => e.outcome)).toEqual(['denied', 'ok']);
  });

  it('sem headers de sessão e com auth configurada, trata como leitor', async () => {
    expect((await route(() => ({}))(request('POST', '/api/queues'))).status).toBe(403);
  });

  it('READ_ONLY barra o admin; erros inesperados viram 500 auditado', async () => {
    readOnly = true;
    expect((await route(() => ({}))(request('POST', '/api/queues', 'admin'))).status).toBe(403);
    readOnly = false;
    const boom = route(() => {
      throw new Error('internal detail');
    });
    const response = await boom(request('POST', '/api/queues', 'admin'));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain('internal detail');
    expect(audit.map((e) => e.outcome)).toEqual(['denied', 'error']);
  });

  it('sem conexão ativa: 409 com code NO_CONNECTION', async () => {
    active = null;
    const handler = vi.fn(() => ({}));
    const response = await route(handler)(request('GET', '/api/topology', 'admin'));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'NO_CONNECTION' });
    expect(handler).not.toHaveBeenCalled();
    const write = await route(handler)(request('POST', '/api/queues', 'admin'));
    expect(write.status).toBe(409);
    expect(audit).toEqual([expect.objectContaining({ outcome: 'denied', status: 409 })]);
    expect(audit[0]).not.toHaveProperty('connection');
  });

  it('escrita para outra conexão ou vhost (ou sem dizer qual) é recusada com CONNECTION_CHANGED', async () => {
    const handler = vi.fn(() => ({}));
    const variants: Record<string, string>[] = [
      {},
      { ...VIEWING, 'X-Connection-Id': 'c2' },
      { ...VIEWING, 'X-Connection-Vhost': 'other' },
      { 'X-Connection-Id': 'c1', 'X-Connection-Session': 'e1' },
    ];
    for (const connection of variants) {
      const response = await route(handler)(request('POST', '/api/queues', 'admin', connection));
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'CONNECTION_CHANGED' });
    }
    expect(handler).not.toHaveBeenCalled();
    expect(audit.map((e) => e.outcome)).toEqual(['denied', 'denied', 'denied', 'denied']);
  });

  it('mesma conexão e vhost, mas sessão antiga (conexão ativa editada) ou sem sessão: 409 CONNECTION_CHANGED', async () => {
    const handler = vi.fn(() => ({}));
    const withoutEpoch = { 'X-Connection-Id': 'c1', 'X-Connection-Vhost': 'orders' };
    for (const connection of [{ ...VIEWING, 'X-Connection-Session': 'e0' }, withoutEpoch]) {
      const response = await route(handler)(request('POST', '/api/queues', 'admin', connection));
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: 'CONNECTION_CHANGED' });
    }
    expect(handler).not.toHaveBeenCalled();
    expect((await route(handler)(request('POST', '/api/queues', 'admin'))).status).toBe(200);
  });

  it('o vhost do header vem codificado e leituras não precisam dos headers', async () => {
    active = { ...session, vhost: 'pedidos/é' };
    const handler = vi.fn(() => ({}));
    const write = await route(handler)(request('POST', '/api/queues', 'admin', { ...VIEWING, 'X-Connection-Vhost': encodeURIComponent('pedidos/é') }));
    expect(write.status).toBe(200);
    expect((await route(handler)(request('GET', '/api/topology', 'admin', {}))).status).toBe(200);
  });

  it('adminOnly barra leitores também em leituras; audit registra leituras', async () => {
    const handler = vi.fn(() => ({ ok: true }));
    const diff = route(handler, { adminOnly: true, audit: true });
    expect((await diff(request('GET', '/api/diff?with=prod', 'viewer'))).status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
    expect((await diff(request('GET', '/api/diff?with=prod', 'admin', {}))).status).toBe(200);
    expect(audit.map((e) => [e.user, e.outcome, e.path])).toEqual([
      ['bob', 'denied', '/api/diff'],
      ['alice', 'ok', '/api/diff'],
    ]);
    // Sem `audit`, leituras admin-only não vão para a auditoria.
    expect((await route(handler, { adminOnly: true })(request('GET', '/api/diagnostics', 'admin'))).status).toBe(200);
    expect(audit).toHaveLength(2);
  });

  it('GETs admin-only, auditados ou que alteram algo exigem o header anti-CSRF (link de outro site não dispara)', async () => {
    const handler = vi.fn(() => ({ ok: true }));
    for (const options of [{ adminOnly: true }, { audit: true }, { writes: true }]) {
      const response = await route(handler, options)(request('GET', '/api/diff?with=prod', 'admin', VIEWING, {}));
      expect(response.status).toBe(403);
      expect((await response.json()).error).toMatch(/X-Requested-With|x-requested-with/i);
    }
    expect(handler).not.toHaveBeenCalled();
    // A tentativa auditada fica registrada como negada.
    expect(audit.map((e) => [e.path, e.outcome])).toEqual([
      ['/api/diff', 'denied'],
      ['/api/diff', 'denied'],
    ]);
    // Leituras comuns continuam funcionando sem o header (ex.: links de exportação).
    expect((await route(handler)(request('GET', '/api/topology', 'admin', VIEWING, {}))).status).toBe(200);
  });

  it('o handler registra na auditoria a outra conexão acessada (diff)', async () => {
    const diff = route(
      ({ auditTarget }) => {
        auditTarget({ connection: 'prod', vhost: 'orders' });
        throw AppError.upstream(raw('down'));
      },
      { adminOnly: true, audit: true },
    );
    expect((await diff(request('GET', '/api/diff?with=prod&vhost=orders', 'admin'))).status).toBe(502);
    expect(audit).toEqual([expect.objectContaining({ connection: 'c1', vhost: 'orders', target: { connection: 'prod', vhost: 'orders' }, outcome: 'error' })]);
  });

  it('erros sem código próprio não trazem code', async () => {
    const response = await route(() => {
      throw AppError.notFound(raw('x'));
    })(request('GET', '/api/x', 'admin'));
    expect(response.status).toBe(404);
    expect(await response.json()).not.toHaveProperty('code');
  });
});

describe('appRoute()', () => {
  it('funciona sem conexão ativa', async () => {
    active = null;
    const handler = vi.fn(({ conn }: { conn: unknown }) => ({ connected: conn !== null }));
    const response = await appRoute(handler)(request('GET', '/api/health'));
    expect(await response.json()).toEqual({ connected: false });
  });

  it('escrita de leitor é negada e auditada', async () => {
    const handler = vi.fn(() => ({}));
    const response = await appRoute(handler)(request('POST', '/api/connections', 'viewer'));
    expect(response.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
    expect(audit).toEqual([expect.objectContaining({ user: 'bob', outcome: 'denied', status: 403, path: '/api/connections' })]);
  });

  it('escritas são permitidas com a conexão em modo leitura e auditadas com a conexão', async () => {
    readOnly = true;
    const response = await appRoute(() => ({ ok: true }))(request('POST', '/api/connections/c1/activate', 'admin'));
    expect(response.status).toBe(200);
    expect(audit).toEqual([expect.objectContaining({ outcome: 'ok', connection: 'c1', vhost: 'orders' })]);
  });

  it('a auditoria de "testar conexão" tem só o caminho, nunca o corpo', async () => {
    const body = JSON.stringify({ host: 'mq', username: 'app', password: 'S3cr3t!pw' });
    const post = new Request('http://localhost/api/connections/test?x=S3cr3t!pw', {
      method: 'POST',
      body,
      headers: { [SESSION_USER_HEADER]: 'alice', [SESSION_ROLE_HEADER]: 'admin' },
    });
    const response = await appRoute(async ({ request }) => ({ received: Object.keys((await request.json()) as object).length }))(post);
    expect(response.status).toBe(200);
    expect(audit).toHaveLength(1);
    expect(audit[0]?.path).toBe('/api/connections/test');
    expect(JSON.stringify(audit)).not.toContain('S3cr3t!pw');
  });

  it('o log de um erro 500 não mostra senhas de URLs', async () => {
    const logged: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void logged.push(args.map(String).join(' ')));
    const response = await appRoute(() => {
      throw new Error('connect failed amqp://u:p@broker:5672/');
    })(request('POST', '/api/x', 'admin'));
    spy.mockRestore();
    expect(response.status).toBe(500);
    expect(logged.join('\n')).toContain('amqp://u:***@broker');
    expect(logged.join('\n')).not.toContain('amqp://u:p@');
  });
});
