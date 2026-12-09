import { describe, expect, it } from 'vitest';
import type { ProbeTarget } from '@/application/ports';
import { isAppError } from '@/domain/shared/errors';
import type { HttpResponse, HttpTransport } from './http-transport';
import { ManagementProbe } from './management-probe';

const target: ProbeTarget = {
  scheme: 'amqp',
  host: 'mq',
  port: 5672,
  vhost: 'orders/eu',
  username: 'app',
  password: 'S3cr3t!pw',
  managementUrl: 'http://mq:15672',
  tls: { caPem: null, skipVerify: false },
};

const json = (status: number, body: unknown, statusText = 'OK'): HttpResponse => ({ status, statusText, text: JSON.stringify(body) });

/** Transporte falso: responde por caminho e registra as URLs chamadas. */
function stub(routes: Record<string, HttpResponse | Error>): HttpTransport & { urls: string[] } {
  const urls: string[] = [];
  const transport = async (url: string) => {
    urls.push(url);
    const path = new URL(url).pathname.replace(/^\/api/, '');
    const answer = routes[path] ?? json(404, { error: 'Object Not Found' }, 'Not Found');
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return Object.assign(transport, { urls });
}

const healthy = {
  '/whoami': json(200, { name: 'app', tags: ['monitoring'] }),
  '/overview': json(200, { rabbitmq_version: '4.1.0' }),
  '/exchanges/orders%2Feu': json(200, { items: [{ name: 'amq.direct' }] }),
};

describe('ManagementProbe', () => {
  it('sucesso traz versão e tags; o vhost vai codificado', async () => {
    const transport = stub(healthy);
    const result = await new ManagementProbe(() => transport).testManagement(target, 5000);
    expect(result).toMatchObject({ ok: true, failure: null, version: '4.1.0', tags: ['monitoring'], missingMonitoring: false });
    expect(transport.urls).toContain('http://mq:15672/api/exchanges/orders%2Feu?page=1&page_size=1&columns=name');
  });

  it('whoami sem monitoring (tags em texto, RabbitMQ 3.x) → missingMonitoring', async () => {
    const result = await new ManagementProbe(() => stub({ ...healthy, '/whoami': json(200, { tags: 'management, policymaker' }) })).testManagement(target, 5000);
    expect(result).toMatchObject({ ok: true, tags: ['management', 'policymaker'], missingMonitoring: true });
  });

  it('401 → authFailed', async () => {
    const result = await new ManagementProbe(() => stub({ '/whoami': json(401, { error: 'not_authorised' }, 'Unauthorized') })).testManagement(target, 5000);
    expect(result).toMatchObject({ ok: false, failure: 'authFailed' });
  });

  it('vhost 404 → vhostNotFound', async () => {
    const result = await new ManagementProbe(() => stub({ ...healthy, '/exchanges/orders%2Feu': json(404, { error: 'Object Not Found' }, 'Not Found') })).testManagement(
      target,
      5000,
    );
    expect(result).toMatchObject({ ok: false, failure: 'vhostNotFound' });
  });

  it('timeout → timeout', async () => {
    const timeout = Object.assign(new Error('The request timed out'), { name: 'TimeoutError' });
    const result = await new ManagementProbe(() => stub({ '/whoami': timeout })).testManagement(target, 5000);
    expect(result).toMatchObject({ ok: false, failure: 'timeout' });
  });

  it('conexão recusada (fetch com cause) → unreachable, sem a senha no detalhe', async () => {
    const refused = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED', message: 'connect ECONNREFUSED http://app:S3cr3t!pw@mq' } });
    const result = await new ManagementProbe(() => stub({ '/whoami': refused })).testManagement(target, 5000);
    expect(result).toMatchObject({ ok: false, failure: 'unreachable' });
    expect(result.detail).not.toContain('S3cr3t!pw');
  });

  it('lista vhosts ordenados; falha vira erro upstream', async () => {
    const list = stub({ '/vhosts': json(200, [{ name: 'b' }, { name: '/' }, { name: 'a' }]) });
    expect(await new ManagementProbe(() => list).listVhosts(target, 5000)).toEqual(['/', 'a', 'b']);
    const failing = new ManagementProbe(() => stub({ '/vhosts': json(401, {}, 'Unauthorized') }));
    const error = await failing.listVhosts(target, 5000).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe('UPSTREAM');
  });
});
