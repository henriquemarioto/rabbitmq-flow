import { describe, expect, it } from 'vitest';
import { buildAmqpUrl, defaultManagementUrl, parseAmqpUrl, redactCredentials, type ParsedAmqpUrl } from './amqp-url';

const parsed = (text: string): ParsedAmqpUrl => {
  const result = parseAmqpUrl(text);
  if (!result.ok) throw new Error(`esperava URL válida: ${result.error.key}`);
  return result.value;
};

describe('parseAmqpUrl', () => {
  it('usa a porta padrão de cada esquema', () => {
    expect(parsed('amqps://u:p@mq.example.com').port).toBe(5671);
    expect(parsed('amqp://u:p@mq.example.com').port).toBe(5672);
    expect(parsed('amqp://u:p@mq.example.com:5000').port).toBe(5000);
  });

  it('vhost vazio ou %2F é o "/" e o resto é decodificado', () => {
    expect(parsed('amqp://h').vhost).toBe('/');
    expect(parsed('amqp://h/').vhost).toBe('/');
    expect(parsed('amqp://h/%2F').vhost).toBe('/');
    expect(parsed('amqp://h/a%2Fb').vhost).toBe('a/b');
    expect(parsed('amqp://h/prod').vhost).toBe('prod');
  });

  it('senha com @ (crua ou codificada)', () => {
    expect(parsed('amqp://user:p%40ss@h').password).toBe('p@ss');
    expect(parsed('amqp://user:p@ss@h')).toMatchObject({ username: 'user', password: 'p@ss', host: 'h' });
    expect(parsed('amqp://app%40x:s%3Ecret@h')).toMatchObject({ username: 'app@x', password: 's>cret' });
  });

  it('sem credenciais e com heartbeat', () => {
    expect(parsed('amqp://h/?heartbeat=5')).toMatchObject({ username: '', password: '', heartbeat: 5 });
    expect(parsed('amqp://h').heartbeat).toBeNull();
  });

  it('recusa esquema errado, URL sem host e texto que não é URL', () => {
    expect(parseAmqpUrl('http://h')).toMatchObject({ ok: false, error: { key: 'connectionUrl.scheme' } });
    expect(parseAmqpUrl('amqp://')).toMatchObject({ ok: false, error: { key: 'connectionUrl.noHost' } });
    expect(parseAmqpUrl('not a url')).toMatchObject({ ok: false, error: { key: 'connectionUrl.invalid' } });
    expect(parseAmqpUrl('amqp://u:%E0%A4%A@h')).toMatchObject({ ok: false, error: { key: 'connectionUrl.invalid' } });
  });

  it('ida e volta: build(parse(x)) preserva os campos', () => {
    for (const text of ['amqps://app%40x:p%40ss%2Fw@mq.example.com:5671/team%2Fa', 'amqp://guest:guest@localhost/%2F', 'amqp://u:p@[::1]:5673/v']) {
      const first = parsed(text);
      const second = parsed(buildAmqpUrl(first, first.username, first.password, 30));
      expect(second).toEqual({ ...first, heartbeat: 30 });
    }
  });

  it('parâmetros extras da query são lidos e repassados ao montar a URL', () => {
    const first = parsed('amqp://u:p@h/v?heartbeat=5&frame_max=8192&locale=en_US');
    expect(first.params).toEqual({ frame_max: '8192', locale: 'en_US' });
    const url = buildAmqpUrl({ ...first, urlParams: { ...first.params, heartbeat: '99' } }, 'u', 'p', 30);
    expect(url).toBe('amqp://u:p@h:5672/v?heartbeat=30&frame_max=8192&locale=en_US');
  });

  it('URL da Management API padrão', () => {
    expect(defaultManagementUrl('amqp', 'h')).toBe('http://h:15672');
    expect(defaultManagementUrl('amqps', 'h')).toBe('https://h:15671');
  });
});

describe('redactCredentials', () => {
  it('esconde senhas de URLs amqp e https dentro de um texto', () => {
    const text = 'connect failed amqp://u:S3cr3t@h:5672/v and https://admin:pw@mgmt:15671/api';
    const redacted = redactCredentials(text);
    expect(redacted).toBe('connect failed amqp://u:***@h:5672/v and https://admin:***@mgmt:15671/api');
    expect(redacted).not.toContain('S3cr3t');
  });

  it('senha com @ crua também some', () => {
    expect(redactCredentials('amqps://u:p@ss@h')).not.toContain('p@ss');
  });

  it('texto sem URL fica igual', () => {
    expect(redactCredentials('ECONNREFUSED 127.0.0.1:5672')).toBe('ECONNREFUSED 127.0.0.1:5672');
    expect(redactCredentials('http://h:15672/api')).toBe('http://h:15672/api');
  });
});
