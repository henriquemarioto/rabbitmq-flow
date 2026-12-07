import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './env';

describe('loadConfig', () => {
  it('usa padrões locais', () => {
    const config = loadConfig({});
    expect(config.amqp.url).toBe('amqp://guest:guest@localhost:5672/%2F?heartbeat=30');
    expect(config.management).toMatchObject({ url: 'http://localhost:15672', user: 'guest', password: 'guest', vhost: '/' });
    expect(config.access).toEqual({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] });
    expect(config.auth).toBeNull();
  });

  it('herda credenciais e vhost da URL AMQP', () => {
    const config = loadConfig({ RABBITMQ_URL: 'amqps://app%40x:s%3Ecret@mq.example.com/prod' });
    expect(config.management).toMatchObject({ url: 'https://mq.example.com:15671', user: 'app@x', password: 's>cret', vhost: 'prod' });
    expect(config.amqp.url).toContain('/prod?heartbeat=30');
    expect(config.amqp.redactedUrl).not.toContain('cret');
  });

  it('aplica RABBITMQ_VHOST na URL AMQP', () => {
    const config = loadConfig({ RABBITMQ_URL: 'amqp://u:p@h:5672', RABBITMQ_VHOST: 'team/a' });
    expect(config.amqp.url).toBe('amqp://u:p@h:5672/team%2Fa?heartbeat=30');
    expect(config.management.vhost).toBe('team/a');
  });

  it('recusa vhosts divergentes', () => {
    expect(() => loadConfig({ RABBITMQ_URL: 'amqp://h/a', RABBITMQ_VHOST: 'b' })).toThrow(ConfigError);
  });

  it('respeita heartbeat da URL e sobrescritas da management', () => {
    const config = loadConfig({
      RABBITMQ_URL: 'amqp://u:p@h/?heartbeat=5',
      RABBITMQ_MGMT_URL: 'https://mgmt.example.com/rabbit/',
      RABBITMQ_USER: 'admin',
      RABBITMQ_PASS: 'x',
    });
    expect(config.amqp.url).toContain('heartbeat=5');
    expect(config.management).toMatchObject({ url: 'https://mgmt.example.com/rabbit', user: 'admin', password: 'x', vhost: '/' });
  });

  it('lê flags de proteção', () => {
    const config = loadConfig({ READ_ONLY: 'true', ALLOW_UNMANAGED_WRITES: '0', PROTECTED_RESOURCES: 'orders.*, audit' });
    expect(config.access).toEqual({ readOnly: true, allowUnmanagedWrites: false, protectedPatterns: ['orders.*', 'audit'] });
    expect(() => loadConfig({ READ_ONLY: 'talvez' })).toThrow(ConfigError);
  });

  it('exige usuário e senha de autenticação juntos', () => {
    expect(() => loadConfig({ AUTH_USERNAME: 'admin' })).toThrow(ConfigError);
    expect(loadConfig({ AUTH_USERNAME: 'admin', AUTH_PASSWORD: 'x' }).auth).toEqual({ admin: { username: 'admin', password: 'x' }, viewer: null });
  });

  it('recusa esquemas que não são AMQP', () => {
    expect(() => loadConfig({ RABBITMQ_URL: 'http://h' })).toThrow(ConfigError);
  });

  it('lê o recorte de exibição e o cache da Management API', () => {
    const defaults = loadConfig({});
    expect(defaults.view).toEqual({ visible: [], maxResources: 300 });
    expect(defaults.management.cacheMs).toBe(1000);

    const custom = loadConfig({ VISIBLE_RESOURCES: 'orders.*, billing', MAX_CANVAS_RESOURCES: '50', RABBITMQ_MGMT_CACHE_MS: '0' });
    expect(custom.view).toEqual({ visible: ['orders.*', 'billing'], maxResources: 50 });
    expect(custom.management.cacheMs).toBe(0);
    expect(() => loadConfig({ MAX_CANVAS_RESOURCES: '1' })).toThrow(ConfigError);
  });

  it('perfis: admin obrigatório para o leitor, nomes distintos', () => {
    expect(loadConfig({}).auth).toBeNull();
    expect(loadConfig({ AUTH_USERNAME: 'a', AUTH_PASSWORD: 'b', AUTH_VIEWER_USERNAME: 'v', AUTH_VIEWER_PASSWORD: 'w' }).auth).toEqual({
      admin: { username: 'a', password: 'b' },
      viewer: { username: 'v', password: 'w' },
    });
    expect(() => loadConfig({ AUTH_VIEWER_USERNAME: 'v', AUTH_VIEWER_PASSWORD: 'w' })).toThrow(ConfigError);
    expect(() => loadConfig({ AUTH_USERNAME: 'a', AUTH_PASSWORD: 'b', AUTH_VIEWER_USERNAME: 'v' })).toThrow(ConfigError);
    expect(() => loadConfig({ AUTH_USERNAME: 'a', AUTH_PASSWORD: 'b', AUTH_VIEWER_USERNAME: 'a', AUTH_VIEWER_PASSWORD: 'w' })).toThrow(ConfigError);
  });

  it('arquivo de auditoria opcional', () => {
    expect(loadConfig({}).auditLogFile).toBeNull();
    expect(loadConfig({ AUDIT_LOG_FILE: 'data/audit.jsonl' }).auditLogFile).toMatch(/data\/audit\.jsonl$/);
  });

  it('chave do cofre: hex ou base64 de 32 bytes', () => {
    const key = Buffer.alloc(32, 5);
    expect(loadConfig({}).vaultKey).toBeNull();
    expect(loadConfig({ CONNECTIONS_ENCRYPTION_KEY: key.toString('hex') }).vaultKey?.equals(key)).toBe(true);
    expect(loadConfig({ CONNECTIONS_ENCRYPTION_KEY: key.toString('base64') }).vaultKey?.equals(key)).toBe(true);
  });

  it.each([Buffer.alloc(31, 5).toString('base64'), 'garbage!value-x', 'ab'.repeat(31)])('chave inválida %#: erro sem ecoar o valor', (value) => {
    let error: unknown;
    try {
      loadConfig({ CONNECTIONS_ENCRYPTION_KEY: value });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toMatch(/CONNECTIONS_ENCRYPTION_KEY must be 32 bytes/);
    expect((error as Error).message).not.toContain(value);
  });

  it('gerenciar conexões é permitido por padrão', () => {
    expect(loadConfig({}).allowConnectionManagement).toBe(true);
    expect(loadConfig({ ALLOW_CONNECTION_MANAGEMENT: 'false' }).allowConnectionManagement).toBe(false);
  });
});
