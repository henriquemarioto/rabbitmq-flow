import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditEntry } from '@/application/ports';
import { AppError } from '@/domain/shared/errors';
import { raw } from '@/i18n';
import { SESSION_ROLE_HEADER, SESSION_USER_HEADER } from './request-guard';

vi.mock('server-only', () => ({}));

const audit: AuditEntry[] = [];
let readOnly = false;
const container = {
  config: { auth: { admin: { username: 'a', password: 'b' }, viewer: null } },
  lifecycle: { start: async () => undefined },
  guard: {
    assertWritable: () => {
      if (readOnly) throw AppError.forbidden(raw('read-only'));
    },
  },
  audit: { record: (entry: AuditEntry) => audit.push(entry) },
};
vi.mock('../container', () => ({ getContainer: () => container }));

const { route } = await import('./route-handler');

const request = (method: string, path: string, role?: string) =>
  new Request(`http://localhost${path}`, {
    method,
    headers: role ? { [SESSION_USER_HEADER]: role === 'admin' ? 'alice' : 'bob', [SESSION_ROLE_HEADER]: role } : {},
  });

beforeEach(() => {
  audit.length = 0;
  readOnly = false;
});

describe('route()', () => {
  it('admin escreve e a ação é auditada (sem query string)', async () => {
    const handler = vi.fn(() => ({ done: true }));
    const response = await route(handler)(request('DELETE', '/api/queues/orders%20x?confirm=orders%20x', 'admin'));
    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
    expect(audit).toEqual([expect.objectContaining({ user: 'alice', role: 'admin', method: 'DELETE', path: '/api/queues/orders x', outcome: 'ok', status: 200 })]);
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
});
