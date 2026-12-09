import { describe, expect, it } from 'vitest';
import { buildAmqpUrl } from '@/domain/connections';
import { ConfigError, loadConfig, type AppConfig } from './env';

/** URL que a sessão monta para a conexão do `.env`. */
function amqpUrlOf(config: AppConfig): string {
  const env = config.envConnection;
  if (!env) throw new Error('sem conexão do .env');
  return buildAmqpUrl(env.profile, env.profile.username, env.secret.password, env.profile.heartbeat ?? config.amqpDefaults.heartbeat);
}

describe('loadConfig', () => {
  it('sem RABBITMQ_URL não há conexão do .env (e variáveis órfãs geram aviso)', () => {
    const config = loadConfig({});
    expect(config.envConnection).toBeNull();
    expect(config.warnings).toEqual([]);
    expect(config.allowConnectionManagement).toBe(true);
    expect(loadConfig({ RABBITMQ_VHOST: 'x', RABBITMQ_PASS: 'secret' }).warnings).toEqual(['RABBITMQ_VHOST, RABBITMQ_PASS ignored: RABBITMQ_URL is not set']);
  });

  it('URL sem credenciais usa os padrões do RabbitMQ', () => {
    const config = loadConfig({ RABBITMQ_URL: 'amqp://localhost:5672' });
    expect(amqpUrlOf(config)).toBe('amqp://guest:guest@localhost:5672/%2F?heartbeat=30');
    expect(config.envConnection?.profile).toMatchObject({ id: 'env', source: 'env', environment: 'dev', managementUrl: 'http://localhost:15672', vhost: '/', username: 'guest' });
    expect(config.envConnection?.secret).toEqual({ password: 'guest', managementUser: 'guest', managementPassword: 'guest' });
    expect(config.globalAccess).toEqual({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] });
    expect(config.envConnection?.profile.settings).toEqual({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] });
    expect(config.auth).toBeNull();
  });

  it('herda credenciais e vhost da URL AMQP', () => {
    const config = loadConfig({ RABBITMQ_URL: 'amqps://app%40x:s%3Ecret@mq.example.com/prod' });
    expect(config.envConnection?.profile).toMatchObject({ managementUrl: 'https://mq.example.com:15671', username: 'app@x', vhost: 'prod', port: 5671 });
    expect(config.envConnection?.secret).toEqual({ password: 's>cret', managementUser: 'app@x', managementPassword: 's>cret' });
    expect(amqpUrlOf(config)).toContain('/prod?heartbeat=30');
    expect(JSON.stringify(config.envConnection?.profile)).not.toContain('cret');
  });

  it('aplica RABBITMQ_VHOST na URL AMQP', () => {
    const config = loadConfig({ RABBITMQ_URL: 'amqp://u:p@h:5672', RABBITMQ_VHOST: 'team/a' });
    expect(amqpUrlOf(config)).toBe('amqp://u:p@h:5672/team%2Fa?heartbeat=30');
    expect(config.envConnection?.profile.vhost).toBe('team/a');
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
    expect(amqpUrlOf(config)).toContain('heartbeat=5');
    expect(config.envConnection?.profile).toMatchObject({ managementUrl: 'https://mgmt.example.com/rabbit', vhost: '/' });
    expect(config.envConnection?.secret).toEqual({ password: 'p', managementUser: 'admin', managementPassword: 'x' });
  });

  it('preserva os outros parâmetros da URL (frame_max, channel_max, locale)', () => {
    const config = loadConfig({ RABBITMQ_URL: 'amqp://u:p@h/v?heartbeat=5&frame_max=131072&channel_max=10&locale=pt_BR' });
    expect(amqpUrlOf(config)).toBe('amqp://u:p@h:5672/v?heartbeat=5&frame_max=131072&channel_max=10&locale=pt_BR');
  });

  it('lê flags de proteção (globais e padrão da conexão do .env)', () => {
    const config = loadConfig({ RABBITMQ_URL: 'amqp://h', READ_ONLY: 'true', ALLOW_UNMANAGED_WRITES: '0', PROTECTED_RESOURCES: 'orders.*, audit' });
    expect(config.globalAccess).toEqual({ readOnly: true, allowUnmanagedWrites: false, protectedPatterns: ['orders.*', 'audit'] });
    expect(config.envConnection?.profile.settings).toEqual({ readOnly: true, allowUnmanagedWrites: false, protectedPatterns: ['orders.*', 'audit'] });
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
    expect(defaults.managementDefaults).toEqual({ timeoutMs: 10_000, cacheMs: 1000 });

    const custom = loadConfig({ VISIBLE_RESOURCES: 'orders.*, billing', MAX_CANVAS_RESOURCES: '50', RABBITMQ_MGMT_CACHE_MS: '0' });
    expect(custom.view).toEqual({ visible: ['orders.*', 'billing'], maxResources: 50 });
    expect(custom.managementDefaults.cacheMs).toBe(0);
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
