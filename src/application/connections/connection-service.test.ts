import { beforeEach, describe, expect, it } from 'vitest';
import type { ConnectionProfile } from '@/domain/connections';
import { ANONYMOUS } from '@/domain/access';
import { isAppError } from '@/domain/shared/errors';
import { connectionCreateSchema, connectionPatchSchema, connectionTestSchema, type ConnectionCreateInput } from '@/shared/api/schemas';
import { FakeActive, FakeProbe, MemoryAppState, MemoryVault } from '@/test/connection-fakes';
import { ConnectionService, type ConnectionServiceDeps } from './connection-service';

const PASSWORD = 'S3cr3t!pw';
const ADMIN = { user: 'alice', role: 'admin' as const };
const VIEWER = { user: 'bob', role: 'viewer' as const };
const CA = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';

const envProfile: ConnectionProfile = {
  id: 'env',
  name: 'Environment (.env)',
  environment: 'dev',
  source: 'env',
  createdAt: new Date(0).toISOString(),
  scheme: 'amqp',
  host: 'localhost',
  port: 5672,
  vhost: '/',
  username: 'guest',
  managementUrl: 'http://localhost:15672',
  tls: { caPem: null, skipVerify: false },
  settings: { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] },
};

const input = (overrides: Partial<ConnectionCreateInput> = {}) =>
  connectionCreateSchema.parse({
    name: 'Orders',
    host: 'mq.example.com',
    port: 5672,
    username: 'app',
    password: PASSWORD,
    managementUrl: 'http://mq.example.com:15672',
    ...overrides,
  });

async function code(run: () => unknown): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    return isAppError(error) ? error.code : 'UNKNOWN';
  }
  return undefined;
}

describe('ConnectionService', () => {
  let vault: MemoryVault;
  let probe: FakeProbe;
  let active: FakeActive;
  let appState: MemoryAppState;
  let deletedState: string[];
  let nextId: number;

  const build = (overrides: Partial<ConnectionServiceDeps> = {}) =>
    new ConnectionService({
      vault,
      envConnection: { profile: envProfile, secret: { password: 'guest' } },
      globalAccess: { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: ['audit'] },
      appState,
      probe,
      ids: { next: () => `c${nextId++}` },
      clock: { now: () => new Date('2026-01-01T00:00:00.000Z') },
      allowManagement: true,
      active,
      deleteState: (id) => deletedState.push(id),
      ...overrides,
    });

  beforeEach(() => {
    vault = new MemoryVault();
    probe = new FakeProbe();
    active = new FakeActive();
    appState = new MemoryAppState();
    deletedState = [];
    nextId = 1;
  });

  it('list nunca contém senha nem PEM da CA', () => {
    const service = build();
    service.create(input({ tls: { caPem: CA } }));
    const listed = service.list(ADMIN);
    const text = JSON.stringify(service.page(ADMIN));
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain('BEGIN CERTIFICATE');
    expect(text).not.toMatch(/"password"|"caPem"|"secret"/);
    expect(listed[1]).toMatchObject({ hasPassword: true, endpoint: { tls: { hasCa: true, skipVerify: false } } });
  });

  it('leitor recebe endpoint null no .env e no cofre, sem endereço, usuário nem dados de CA', () => {
    const service = build();
    service.create(input({ name: 'Orders', host: 'mq.secret-host.internal', username: 'orders-app', managementUrl: 'https://mgmt.secret-host.internal:15671', tls: { caPem: CA, skipVerify: true } }));
    service.create(input({ name: 'Billing', host: 'billing.secret-host.internal', username: 'billing-app', managementUrl: 'http://billing.secret-host.internal:15672' }));
    const page = service.page(VIEWER);
    expect(page.connections.map((c) => [c.id, c.endpoint])).toEqual([
      ['env', null],
      ['c2', null],
      ['c1', null],
    ]);
    expect(service.list(VIEWER).every((c) => c.endpoint === null)).toBe(true);
    // O resto do resumo continua lá: nome, vhost e proteções.
    expect(page.connections.find((c) => c.id === 'c1')).toMatchObject({ name: 'Orders', vhost: '/', hasPassword: true });

    const text = JSON.stringify(page);
    for (const leaked of [
      'localhost', 'guest', 'http://localhost:15672',
      'mq.secret-host.internal', 'orders-app', 'https://mgmt.secret-host.internal:15671',
      'billing.secret-host.internal', 'billing-app', 'http://billing.secret-host.internal:15672',
      'secret-host', 'BEGIN CERTIFICATE', PASSWORD,
    ]) {
      expect(text, leaked).not.toContain(leaked);
    }
    expect(text).not.toMatch(/"host"|"port"|"username"|"managementUrl"|"scheme"|"tls"|"hasCa"|"skipVerify"|"caPem"/);
  });

  it.each([
    ['administrador', ADMIN],
    ['sessão anônima (auth desligada)', ANONYMOUS],
  ])('%s recebe o endpoint completo do .env e do cofre', (_, session) => {
    const service = build();
    service.create(input({ host: 'mq.example.com', username: 'app', managementUrl: 'https://mq.example.com:15671', tls: { caPem: CA, skipVerify: false } }));
    const [env, saved] = service.page(session).connections;
    expect(env?.endpoint).toEqual({
      scheme: 'amqp',
      host: 'localhost',
      port: 5672,
      username: 'guest',
      managementUrl: 'http://localhost:15672',
      tls: { hasCa: false, skipVerify: false },
    });
    expect(saved?.endpoint).toMatchObject({
      host: 'mq.example.com',
      port: 5672,
      username: 'app',
      managementUrl: 'https://mq.example.com:15671',
      tls: { hasCa: true, skipVerify: false },
    });
    expect(JSON.stringify(service.page(session))).not.toContain('BEGIN CERTIFICATE');
  });

  it('create e update devolvem o endpoint (são escritas de administrador)', async () => {
    const service = build();
    const created = service.create(input());
    expect(created.endpoint).toMatchObject({ host: 'mq.example.com', username: 'app' });
    const updated = await service.update(created.id, connectionPatchSchema.parse({ host: 'mq2.example.com', password: 'pw2' }));
    expect(updated.endpoint).toMatchObject({ host: 'mq2.example.com' });
  });

  it('lista a conexão do .env primeiro e as salvas pelo último uso', () => {
    const service = build();
    service.create(input({ name: 'A' }));
    service.create(input({ name: 'B' }));
    appState.state.lastUsed = { c2: '2026-02-01T00:00:00.000Z' };
    expect(service.list(ADMIN).map((c) => [c.id, c.editable])).toEqual([
      ['env', false],
      ['c2', true],
      ['c1', true],
    ]);
  });

  it('expõe o último vhost das salvas; a do .env segue o vhost do .env', () => {
    const service = build();
    service.create(input({ name: 'A' }));
    appState.state.lastVhost = { c1: 'orders', env: 'other' };
    const byId = Object.fromEntries(service.list(ADMIN).map((c) => [c.id, c.lastVhost]));
    expect(byId).toEqual({ env: null, c1: 'orders' });
  });

  it('produção nasce em modo leitura; dev herda o servidor', () => {
    const service = build();
    expect(service.create(input({ environment: 'prod' })).settings.readOnly).toBe(true);
    expect(service.create(input({ environment: 'prod', readOnly: false })).settings.readOnly).toBe(false);
    expect(service.create(input()).settings).toEqual({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] });
  });

  it('editar sem senha mantém a antiga; com senha substitui; recarrega a sessão ativa', async () => {
    const service = build();
    const { id } = service.create(input());
    await service.update(id, connectionPatchSchema.parse({ name: 'Renamed' }));
    expect(vault.items.get(id)?.secret.password).toBe(PASSWORD);
    expect(vault.items.get(id)?.name).toBe('Renamed');
    await service.update(id, connectionPatchSchema.parse({ password: 'new-pw' }));
    expect(vault.items.get(id)?.secret.password).toBe('new-pw');
    expect(active.calls).toEqual([`reload ${id}`, `reload ${id}`]);
  });

  it('mudar o endereço exige digitar a senha de novo', async () => {
    const service = build();
    const { id } = service.create(input());
    expect(await code(() => service.update(id, connectionPatchSchema.parse({ host: 'evil.example' })))).toBe('VALIDATION');
    expect(await code(() => service.update(id, connectionPatchSchema.parse({ managementUrl: 'http://evil.example:15672' })))).toBe('VALIDATION');
    expect(vault.items.get(id)?.host).toBe('mq.example.com');
    await service.update(id, connectionPatchSchema.parse({ host: 'other.example', password: 'pw2' }));
    expect(vault.items.get(id)?.host).toBe('other.example');
  });

  it('CA: null remove, ausente mantém', async () => {
    const service = build();
    const { id } = service.create(input({ tls: { caPem: CA } }));
    await service.update(id, connectionPatchSchema.parse({ tls: { skipVerify: true }, password: 'pw2' }));
    expect(vault.items.get(id)?.tls).toEqual({ caPem: CA, skipVerify: true });
    await service.update(id, connectionPatchSchema.parse({ tls: { caPem: null } }));
    expect(vault.items.get(id)?.tls).toEqual({ caPem: null, skipVerify: true });
  });

  it('enfraquecer o TLS (ignorar verificação, CA nova) exige a senha ao editar, testar e listar vhosts', async () => {
    const service = build();
    const { id } = service.create(input({ scheme: 'amqps', tls: { caPem: CA } }));
    const OTHER_CA = CA.replace('MIIB', 'MIIC');
    for (const tls of [{ skipVerify: true }, { caPem: OTHER_CA }]) {
      expect(await code(() => service.update(id, connectionPatchSchema.parse({ tls })))).toBe('VALIDATION');
      expect(await code(() => service.test(connectionTestSchema.parse({ id, tls })))).toBe('VALIDATION');
      expect(await code(() => service.vhosts(connectionTestSchema.parse({ id, tls })))).toBe('VALIDATION');
    }
    expect(vault.items.get(id)?.tls).toEqual({ caPem: CA, skipVerify: false });
    expect(probe.targets).toHaveLength(0);
    // Mesmo TLS, ou remover a CA (volta às CAs do sistema): a senha salva continua valendo.
    await service.update(id, connectionPatchSchema.parse({ tls: { skipVerify: false, caPem: CA } }));
    await service.update(id, connectionPatchSchema.parse({ tls: { caPem: null } }));
    expect(vault.items.get(id)?.tls).toEqual({ caPem: null, skipVerify: false });
    // Com a senha digitada de novo, a mudança é aceita.
    await service.update(id, connectionPatchSchema.parse({ tls: { skipVerify: true }, password: 'pw2' }));
    expect(vault.items.get(id)?.tls.skipVerify).toBe(true);
  });

  it('a conexão do .env não pode ser editada nem apagada', async () => {
    const service = build();
    expect(await code(() => service.update('env', {}))).toBe('FORBIDDEN');
    expect(await code(() => service.delete('env', 'Environment (.env)'))).toBe('FORBIDDEN');
  });

  it('apagar exige confirmação, desativa se ativa e remove o estado', async () => {
    const service = build();
    const { id } = service.create(input());
    active.session = { id, vhost: '/' };
    expect(await code(() => service.delete(id, 'errado'))).toBe('PRECONDITION');
    expect(vault.items.has(id)).toBe(true);
    await service.delete(id, 'Orders');
    expect(vault.items.has(id)).toBe(false);
    expect(active.calls).toEqual(['deactivate']);
    expect(appState.forgotten).toEqual([id]);
    expect(deletedState).toEqual([id]);
  });

  it('testar com id usa a senha salva (mesmo endereço)', async () => {
    const service = build();
    const { id } = service.create(input());
    const result = await service.test(connectionTestSchema.parse({ id, vhost: 'orders' }));
    expect(result.amqp.ok).toBe(true);
    expect(probe.targets[0]).toMatchObject({ host: 'mq.example.com', vhost: 'orders', password: PASSWORD });
    expect(await code(() => service.test(connectionTestSchema.parse({ id, host: 'evil.example' })))).toBe('VALIDATION');
  });

  it('testar sem campos obrigatórios é erro de validação', async () => {
    expect(await code(() => build().test(connectionTestSchema.parse({ host: 'h' })))).toBe('VALIDATION');
  });

  it('os detalhes do teste saem sem credenciais', async () => {
    probe.amqp = () => ({ ok: false, failure: 'unknown', detail: `failed amqp://app:${PASSWORD}@mq:5672 (password ${PASSWORD})`, latencyMs: 1 });
    const result = await build().test(connectionTestSchema.parse({ ...input(), password: PASSWORD }));
    expect(result.amqp.detail).toContain('amqp://app:***@mq');
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it('vhosts só com o id lista os da conexão salva', async () => {
    const service = build();
    const { id } = service.create(input());
    expect(await service.vhosts({ id })).toEqual(['/', 'orders']);
    expect(probe.targets[0]).toMatchObject({ password: PASSWORD });
  });

  it('ALLOW_CONNECTION_MANAGEMENT=false: 403 ao gerenciar e só a conexão do .env', async () => {
    vault.items.set('c9', { ...envProfile, id: 'c9', name: 'saved', source: 'vault', secret: { password: PASSWORD } });
    const service = build({ allowManagement: false });
    expect(await code(() => service.create(input()))).toBe('FORBIDDEN');
    expect(await code(() => service.update('c9', {}))).toBe('FORBIDDEN');
    expect(await code(() => service.delete('c9', 'saved'))).toBe('FORBIDDEN');
    expect(await code(() => service.test(connectionTestSchema.parse({ ...input() })))).toBe('FORBIDDEN');
    expect(await code(() => service.vhosts({ host: 'x' }))).toBe('FORBIDDEN');
    expect(await code(() => service.resolve('c9'))).toBe('FORBIDDEN');
    expect(service.list(ADMIN).map((c) => c.id)).toEqual(['env']);
    expect(service.page(ADMIN).managementAllowed).toBe(false);
    await service.activate('env');
    expect(await service.vhosts({ id: 'env' })).toEqual(['/', 'orders']);
  });

  it('resolve soma as proteções globais e o READ_ONLY do servidor vence', () => {
    const service = build({ globalAccess: { readOnly: true, allowUnmanagedWrites: false, protectedPatterns: ['audit'] } });
    const { id } = service.create(input({ protectedPatterns: 'orders.*' }));
    expect(service.resolve(id, 'v2')).toMatchObject({
      vhost: 'v2',
      access: { readOnly: true, readOnlySource: 'global', protectedPatterns: ['audit', 'orders.*'] },
    });
    expect(service.list(ADMIN)[1]?.effective).toEqual({ readOnly: true, readOnlySource: 'global' });
  });

  it('cofre trancado: escrita e ativação recusadas com 409', async () => {
    const service = build();
    const { id } = service.create(input());
    vault.locked = true;
    expect(await code(() => service.resolve(id))).toBe('PRECONDITION');
    expect(await code(() => service.update(id, {}))).toBe('PRECONDITION');
    expect(service.page(ADMIN).vault.state).toBe('locked');
  });

  it('id desconhecido é 404', async () => {
    expect(await code(() => build().resolve('nope'))).toBe('NOT_FOUND');
  });
});
