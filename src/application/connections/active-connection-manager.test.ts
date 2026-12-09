import { beforeEach, describe, expect, it } from 'vitest';
import type { ActiveTarget, AppState, AppStateRepository } from '@/application/ports';
import type { ConnectionProfile } from '@/domain/connections';
import { FakeSessionFactory } from '@/test/fakes';
import { ActiveConnectionManager } from './active-connection-manager';
import { StaticConnectionResolver } from '@/test/static-connection-resolver';

class MemoryAppState implements AppStateRepository {
  state: AppState = { version: 1, active: null, lastUsed: {}, lastVhost: {} };
  written = false;
  exists() {
    return this.written;
  }
  get() {
    return structuredClone(this.state);
  }
  setActive(target: ActiveTarget | null) {
    this.written = true;
    this.state.active = target;
    if (target) this.state.lastVhost[target.id] = target.vhost;
  }
  touch(id: string, iso: string) {
    this.written = true;
    this.state.lastUsed[id] = iso;
  }
  forget(id: string) {
    delete this.state.lastUsed[id];
  }
}

const profile = (id: string, vhost = '/'): ConnectionProfile => ({
  id,
  name: id,
  environment: 'dev',
  source: id === 'env' ? 'env' : 'vault',
  createdAt: new Date(0).toISOString(),
  scheme: 'amqp',
  host: 'h',
  port: 5672,
  vhost,
  username: 'u',
  managementUrl: 'http://h:15672',
  tls: { caPem: null, skipVerify: false },
  settings: { readOnly: id === 'prod', allowUnmanagedWrites: false, protectedPatterns: [] },
});

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ActiveConnectionManager', () => {
  let factory: FakeSessionFactory;
  let appState: MemoryAppState;
  let errors: string[];
  const build = (fallbackId: string | null = 'env') =>
    new ActiveConnectionManager({
      factory,
      resolver: new StaticConnectionResolver(
        [profile('env', 'flow'), profile('a'), profile('prod')].map((p) => ({ profile: p, secret: { password: 'amqp://u:S3cr3t@h' } })),
        { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: ['audit'] },
      ),
      appState,
      clock: { now: () => new Date('2026-01-01T00:00:00.000Z') },
      fallbackId,
      logError: (message) => errors.push(message),
    });

  beforeEach(() => {
    factory = new FakeSessionFactory();
    appState = new MemoryAppState();
    errors = [];
  });

  it('a segunda ativação descarta a primeira antes de criar a próxima', async () => {
    const manager = build();
    await manager.activate('a');
    await manager.activate('env', 'other');
    await flushMicrotasks();
    expect(factory.calls).toEqual(['create a@/', 'start a@/', 'dispose a@/', 'disposed a@/', 'create env@other', 'start env@other']);
    expect(manager.current()?.id).toBe('env');
    expect(appState.state.active).toEqual({ id: 'env', vhost: 'other' });
    expect(appState.state.lastUsed).toEqual({ a: '2026-01-01T00:00:00.000Z', env: '2026-01-01T00:00:00.000Z' });
  });

  it('aplica as proteções efetivas (globais + da conexão)', async () => {
    await build().activate('prod');
    expect(factory.created[0]?.access).toEqual({ readOnly: true, readOnlySource: 'connection', allowUnmanagedWrites: false, protectedPatterns: ['audit'] });
  });

  it('ativações simultâneas são serializadas', async () => {
    const manager = build();
    let release: () => void = () => undefined;
    factory.disposeDelay = new Promise((resolve) => (release = resolve));
    await manager.activate('a');
    const second = manager.activate('env');
    const third = manager.activate('a', 'v2');
    await flushMicrotasks();
    // O descarte de "a" está pendente: nada foi criado ainda.
    expect(factory.calls.filter((c) => c.startsWith('create'))).toEqual(['create a@/']);
    release();
    await Promise.all([second, third]);
    expect(factory.calls.filter((c) => !c.startsWith('start'))).toEqual([
      'create a@/',
      'dispose a@/',
      'disposed a@/',
      'create env@flow',
      'dispose env@flow',
      'disposed env@flow',
      'create a@v2',
    ]);
    expect(manager.current()?.vhost).toBe('v2');
  });

  it('deactivate deixa current() nulo e lembra que não há conexão ativa', async () => {
    const manager = build();
    await manager.activate('a');
    await manager.deactivate();
    expect(manager.current()).toBeNull();
    expect(appState.state.active).toBeNull();
    expect(factory.calls).toContain('dispose a@/');
  });

  it('restore usa o app-state, depois a conexão do .env, depois nenhuma', async () => {
    appState.setActive({ id: 'a', vhost: 'v9' });
    const fromState = build();
    await fromState.restore();
    expect(fromState.current()).toMatchObject({ id: 'a', vhost: 'v9' });

    appState = new MemoryAppState();
    const firstBoot = build();
    await firstBoot.restore();
    expect(firstBoot.current()).toMatchObject({ id: 'env', vhost: 'flow' });

    appState = new MemoryAppState();
    appState.setActive(null);
    const deactivated = build();
    await deactivated.restore();
    expect(deactivated.current()).toBeNull();

    appState = new MemoryAppState();
    const noEnv = build(null);
    await noEnv.restore();
    expect(noEnv.current()).toBeNull();
  });

  it('restore da conexão do .env segue o vhost do .env', async () => {
    appState.setActive({ id: 'env', vhost: 'old' });
    const manager = build();
    await manager.restore();
    expect(manager.current()?.vhost).toBe('flow');
  });

  it('restore de conexão desconhecida registra o erro (sem senha) e fica sem sessão', async () => {
    appState.setActive({ id: 'gone', vhost: '/' });
    const manager = build();
    await manager.restore();
    expect(manager.current()).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/gone/);
  });

  it('falha na fábrica deixa sem sessão e não altera o app-state', async () => {
    const manager = build();
    await manager.activate('a');
    const before = appState.get();
    factory.failNext = new Error('boom amqp://u:S3cr3t@h');
    await expect(manager.activate('env')).rejects.toThrow('boom');
    expect(manager.current()).toBeNull();
    expect(appState.get()).toEqual(before);
    // A fila de operações continua funcionando depois da falha.
    await manager.activate('env');
    expect(manager.current()?.id).toBe('env');
  });

  it('id desconhecido falha com notFound', async () => {
    await expect(build().activate('nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('ativação com id desconhecido mantém a sessão anterior funcionando', async () => {
    const manager = build();
    await manager.activate('a', 'v1');
    await expect(manager.activate('nope')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(manager.current()).toMatchObject({ id: 'a', vhost: 'v1' });
    expect(factory.calls).not.toContain('dispose a@v1');
    expect(appState.state.active).toEqual({ id: 'a', vhost: 'v1' });
  });

  it('reloadIfActive recria só a conexão ativa, no mesmo vhost', async () => {
    const manager = build();
    await manager.activate('a', 'v1');
    await manager.reloadIfActive('env');
    expect(factory.calls.filter((c) => c.startsWith('create'))).toEqual(['create a@v1']);
    await manager.reloadIfActive('a');
    expect(factory.calls.filter((c) => c.startsWith('create'))).toEqual(['create a@v1', 'create a@v1']);
  });

  it('dispose (desligamento) descarta a sessão mas mantém a conexão ativa para o próximo boot', async () => {
    const manager = build();
    await manager.activate('a');
    manager.flush();
    await manager.dispose();
    expect(factory.calls).toEqual(expect.arrayContaining(['flush a@/', 'dispose a@/']));
    expect(manager.current()).toBeNull();
    expect(appState.state.active).toEqual({ id: 'a', vhost: '/' });
  });
});
