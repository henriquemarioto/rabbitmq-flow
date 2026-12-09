import { describe, expect, it } from 'vitest';
import {
  activateSchema,
  connectionCreateSchema,
  connectionIdParam,
  connectionPatchSchema,
  consumerPatchSchema,
  createQueueSchema,
  diffQuerySchema,
  producerPatchSchema,
  peekQuerySchema,
  publishToQueueSchema,
  routingQuerySchema,
} from './schemas';

describe('API schemas', () => {
  it('PATCH de producer não sobrescreve campos ausentes', () => {
    expect(producerPatchSchema.parse({ target: null })).toEqual({ target: null });
  });

  it('PATCH de producer converte vazio em null e string em número', () => {
    expect(producerPatchSchema.parse({ priority: '', rate: '2' })).toEqual({ priority: null, rate: 2 });
  });

  it('PATCH de consumer sem fila mantém a fila atual', () => {
    expect(consumerPatchSchema.parse({ name: 'w' })).toEqual({ name: 'w' });
    expect(consumerPatchSchema.parse({ queue: null })).toEqual({ queue: null });
  });

  it('criação de fila monta o QueueSpec com DLX', () => {
    const { spec, withDeadLetterQueue } = createQueueSchema.parse({
      name: 'orders',
      messageTtl: '5000',
      maxLength: '',
      deadLetterExchange: 'orders.dlx',
      autoDlq: true,
    });
    expect(spec).toMatchObject({ name: 'orders', type: 'classic', messageTtl: 5000, maxLength: null });
    expect(spec.deadLetter).toEqual({ exchange: 'orders.dlx', routingKey: null });
    expect(withDeadLetterQueue).toBe(false);
  });

  it('rejeita fila sem nome', () => {
    expect(() => createQueueSchema.parse({ name: '  ' })).toThrow(/validation.nameRequired/);
  });

  it('publicação limita a quantidade', () => {
    expect(publishToQueueSchema.parse({ payload: 'x' })).toMatchObject({ count: 1, priority: null, persistent: true });
    expect(() => publishToQueueSchema.parse({ count: 5000 })).toThrow();
  });
});

describe('schemas de conexão', () => {
  const valid = { name: 'Orders', host: 'mq.example.com', port: '5672', username: 'app', password: 'pw', managementUrl: 'http://mq.example.com:15672/' };
  const fails = (value: unknown) => !connectionCreateSchema.safeParse(value).success;

  it('aceita o básico e aplica padrões', () => {
    expect(connectionCreateSchema.parse(valid)).toMatchObject({
      scheme: 'amqp',
      port: 5672,
      vhost: '/',
      environment: 'dev',
      managementUrl: 'http://mq.example.com:15672',
      tls: { caPem: null, skipVerify: false },
    });
    expect(connectionCreateSchema.parse({ ...valid, host: '[::1]' }).host).toBe('[::1]');
  });

  it('host só aceita nome ou IP (sem injeção de usuário, caminho ou porta)', () => {
    for (const host of ['a/b', 'a@b', 'a:5672', 'a?b', 'a#b', 'a b', '', 'x'.repeat(254)]) expect(fails({ ...valid, host }), host).toBe(true);
  });

  it('Management URL: só http(s), sem credenciais, query nem fragmento', () => {
    for (const managementUrl of ['http://u:p@mq:15672', 'http://u@mq:15672', 'ftp://mq', 'javascript:alert(1)', 'http://mq:15672/?x=1', 'http://mq:15672/#a', `http://mq/${'a'.repeat(2050)}`]) {
      expect(fails({ ...valid, managementUrl }), managementUrl).toBe(true);
    }
  });

  it('limites: porta, vhost, senha, PEM e padrões', () => {
    expect(fails({ ...valid, port: 0 })).toBe(true);
    expect(fails({ ...valid, port: 65_536 })).toBe(true);
    expect(fails({ ...valid, vhost: 'v'.repeat(256) })).toBe(true);
    expect(fails({ ...valid, password: '' })).toBe(true);
    expect(fails({ ...valid, password: 'p'.repeat(1025) })).toBe(true);
    const pem = `-----BEGIN CERTIFICATE-----\n${'A'.repeat(65_536)}`;
    expect(fails({ ...valid, tls: { caPem: pem } })).toBe(true);
    expect(fails({ ...valid, tls: { caPem: 'not a cert' } })).toBe(true);
    expect(fails({ ...valid, protectedPatterns: Array.from({ length: 51 }, (_, i) => `p${i}`).join(',') })).toBe(true);
    expect(connectionCreateSchema.parse({ ...valid, protectedPatterns: 'a, b.*' }).protectedPatterns).toEqual(['a', 'b.*']);
  });

  it('id fora do padrão é recusado', () => {
    for (const id of ['../x', 'a/b', '', 'x'.repeat(65), 'a b']) expect(connectionIdParam.safeParse({ id }).success, id).toBe(false);
    expect(connectionIdParam.safeParse({ id: 'c1a2_b-3' }).success).toBe(true);
  });

  it('PATCH: ausente fica ausente; CA vazia vira null (remover)', () => {
    expect(connectionPatchSchema.parse({ name: 'x' })).toEqual({ name: 'x' });
    expect(connectionPatchSchema.parse({ tls: { caPem: '' } })).toEqual({ tls: { caPem: null } });
    expect(connectionPatchSchema.parse({ tls: {} })).toEqual({ tls: {} });
  });

  it('ativação limita o vhost', () => {
    expect(activateSchema.parse({})).toEqual({});
    expect(activateSchema.safeParse({ vhost: 'v'.repeat(256) }).success).toBe(false);
  });

  describe('routingQuerySchema', () => {
    it('padrões: default exchange, sem headers', () => {
      expect(routingQuerySchema.parse({})).toEqual({ exchange: '', routingKey: '', headers: {} });
    });

    it('headers em JSON com texto, número e booleano', () => {
      expect(routingQuerySchema.parse({ headers: '{"a":"x","n":2,"b":true}' }).headers).toEqual({ a: 'x', n: 2, b: true });
    });

    it('recusa JSON inválido, objetos aninhados e texto longo demais', () => {
      expect(routingQuerySchema.safeParse({ headers: '{nope' }).success).toBe(false);
      expect(routingQuerySchema.safeParse({ headers: '{"a":{"b":1}}' }).success).toBe(false);
      expect(routingQuerySchema.safeParse({ headers: '[1]' }).success).toBe(false);
      expect(routingQuerySchema.safeParse({ headers: JSON.stringify({ a: 'x'.repeat(5000) }) }).success).toBe(false);
    });

    it('no máximo 50 headers', () => {
      const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, i]));
      const result = routingQuerySchema.safeParse({ headers: JSON.stringify(many) });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe('validation.headersTooMany');
    });

    it('limita exchange e routing key', () => {
      expect(routingQuerySchema.safeParse({ routingKey: 'k'.repeat(256) }).success).toBe(false);
    });
  });

  it('espiar: de 1 a 100 mensagens', () => {
    expect(peekQuerySchema.parse({})).toEqual({ count: 10 });
    expect(peekQuerySchema.parse({ count: '100' })).toEqual({ count: 100 });
    expect(peekQuerySchema.safeParse({ count: '0' }).success).toBe(false);
    expect(peekQuerySchema.safeParse({ count: '101' }).success).toBe(false);
  });

  it('diff: id de conexão seguro e vhost limitado', () => {
    expect(diffQuerySchema.parse({ with: 'prod_1' })).toEqual({ with: 'prod_1' });
    expect(diffQuerySchema.parse({ with: 'prod', vhost: 'orders' })).toEqual({ with: 'prod', vhost: 'orders' });
    for (const input of [{}, { with: '../etc' }, { with: 'a'.repeat(65) }, { with: 'p', vhost: '' }, { with: 'p', vhost: 'v'.repeat(256) }]) {
      expect(diffQuerySchema.safeParse(input).success).toBe(false);
    }
  });
});
