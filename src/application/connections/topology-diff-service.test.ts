import { describe, expect, it } from 'vitest';
import type { Definitions } from '@/domain/broker';
import { isAppError } from '@/domain/shared/errors';
import type { ConnectionResolver, DefinitionsReaderFactory, ResolvedConnection } from '../ports';
import { TopologyDiffService } from './topology-diff-service';

const definitions = (queues: string[]): Definitions => ({
  rabbit_version: '4',
  rabbitmq_version: '4',
  exchanges: [],
  queues: queues.map((name) => ({ name, vhost: '/', durable: true, auto_delete: false, arguments: {} })),
  bindings: [],
  policies: [],
});

const resolved = (id: string, vhost?: string): ResolvedConnection =>
  ({
    profile: { id, name: `name-${id}`, vhost: '/' },
    secret: { password: 'S3cr3t!pw' },
    vhost: vhost ?? '/',
    access: {},
  }) as unknown as ResolvedConnection;

function setup() {
  const created: ResolvedConnection[] = [];
  const resolver: ConnectionResolver = { resolve: (id, vhost) => resolved(id, vhost) };
  // Só um leitor de definições (Management API): a fábrica não tem como abrir AMQP.
  const readers: DefinitionsReaderFactory = {
    create: (target) => {
      created.push(target);
      return { read: async () => definitions(['shared', 'only-right']) };
    },
  };
  const active = { id: 'staging', vhost: '/', connection: { name: 'Staging' }, definitions: { read: async () => definitions(['shared', 'only-left']) } };
  return { service: new TopologyDiffService({ resolver, readers }), created, active };
}

describe('TopologyDiffService', () => {
  it('compara a conexão ativa com a outra, lida pela fábrica de leitores', async () => {
    const { service, created, active } = setup();
    const view = await service.compare(active, { with: 'prod', vhost: 'orders' });
    expect(created.map((t) => [t.profile.id, t.vhost])).toEqual([['prod', 'orders']]);
    expect(view.left).toEqual({ id: 'staging', name: 'Staging', vhost: '/' });
    expect(view.right).toEqual({ id: 'prod', name: 'name-prod', vhost: 'orders' });
    expect(view.diff.queues.missing).toEqual(['only-left']);
    expect(view.diff.queues.extra).toEqual(['only-right']);
    expect(JSON.stringify(view)).not.toContain('S3cr3t!pw');
  });

  it('recusa comparar a conexão ativa com ela mesma (mesmo vhost)', async () => {
    const { service, created, active } = setup();
    const error = await service.compare(active, { with: 'staging' }).catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe('VALIDATION');
    expect(created).toHaveLength(0);
    // Outro vhost da mesma conexão é permitido.
    await expect(service.compare(active, { with: 'staging', vhost: 'other' })).resolves.toBeDefined();
  });
});
