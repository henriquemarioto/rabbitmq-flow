import { describe, expect, it } from 'vitest';
import type { Binding, Exchange, Queue } from '@/domain/broker';
import { CODEGEN_LANGUAGES, generateDeclaration, type CodegenLanguage } from './index';
import { doubleQuoted, identifier, singleQuoted } from './values';

const queue = (extra: Partial<Queue>): Queue =>
  ({ name: 'orders', durable: true, autoDelete: false, exclusive: false, arguments: {}, policy: null, ...extra }) as Queue;

const quorum = queue({ name: 'payments', arguments: { 'x-queue-type': 'quorum', 'x-delivery-limit': 5 } });
const classic = queue({ arguments: { 'x-queue-type': 'classic', 'x-message-ttl': 60000, 'x-max-length': 1000, 'x-dead-letter-exchange': 'orders.dlx' } });
const headersExchange: Exchange = { name: 'reports', type: 'headers', durable: true, autoDelete: false, internal: false, alternateExchange: null, arguments: {}, rateIn: 0, rateOut: 0 };
const headersBinding: Binding = {
  source: 'reports',
  destination: 'reports.pdf',
  destinationType: 'queue',
  routingKey: '',
  arguments: { 'x-match': 'all', format: 'pdf', version: 2 },
  propertiesKey: 'pk',
};

const gen = (language: CodegenLanguage, target: Parameters<typeof generateDeclaration>[0], notes = {}) => generateDeclaration(target, language, notes);

describe('generateDeclaration', () => {
  it('Node.js (amqplib)', () => {
    const code = gen('node', { kind: 'queue', queue: quorum, bindings: [] });
    expect(code).toContain("await channel.assertQueue('payments', {");
    expect(code).toContain("'x-queue-type': 'quorum',");
    expect(code).toContain("'x-delivery-limit': 5,");
    const ex = gen('node', { kind: 'exchange', exchange: headersExchange, bindings: [headersBinding] });
    expect(ex).toContain("await channel.assertExchange('reports', 'headers', {");
    expect(ex).toContain("await channel.bindQueue('reports.pdf', 'reports', '', {");
    expect(ex).toContain("'version': 2,");
  });

  it('Python (pika)', () => {
    const code = gen('python', { kind: 'queue', queue: classic, bindings: [] });
    expect(code).toContain("queue='orders',");
    expect(code).toContain('durable=True,');
    expect(code).toContain("'x-message-ttl': 60000,");
    expect(code).toContain("'x-dead-letter-exchange': 'orders.dlx',");
    const ex = gen('python', { kind: 'exchange', exchange: headersExchange, bindings: [headersBinding] });
    expect(ex).toContain("exchange_type='headers',");
    expect(ex).toContain('channel.queue_bind(');
    expect(ex).toContain("'x-match': 'all',");
  });

  it('Java (Spring AMQP): inteiros como Integer', () => {
    const code = gen('java', { kind: 'queue', queue: quorum, bindings: [] });
    expect(code).toContain('QueueBuilder.durable("payments")');
    expect(code).toContain('Map.entry("x-delivery-limit", (Object) 5)');
    expect(code).toContain('public Queue paymentsQueue()');
    const ex = gen('java', { kind: 'exchange', exchange: headersExchange, bindings: [headersBinding] });
    expect(ex).toContain('ExchangeBuilder.headersExchange("reports")');
    expect(ex).toContain('new Binding("reports.pdf", Binding.DestinationType.QUEUE, "reports", ""');
    expect(ex).toContain('Map.entry("version", (Object) 2)');
  });

  it('Go (amqp091-go): inteiros como int32', () => {
    const code = gen('go', { kind: 'queue', queue: classic, bindings: [] });
    expect(code).toContain('ch.QueueDeclare(');
    expect(code).toContain('"x-message-ttl": int32(60000),');
    expect(code).toContain('"x-max-length": int32(1000),');
    expect(gen('go', { kind: 'queue', queue: queue({ arguments: { 'x-max-length-bytes': 10_000_000_000 } }), bindings: [] })).toContain('int64(10000000000)');
    const ex = gen('go', { kind: 'exchange', exchange: headersExchange, bindings: [headersBinding] });
    expect(ex).toContain('ch.QueueBind("reports.pdf", "", "reports", false, amqp.Table{');
  });

  it('.NET (RabbitMQ.Client 7)', () => {
    const code = gen('dotnet', { kind: 'queue', queue: quorum, bindings: [] });
    expect(code).toContain('await channel.QueueDeclareAsync(');
    expect(code).toContain('["x-delivery-limit"] = 5,');
    const ex = gen('dotnet', { kind: 'exchange', exchange: headersExchange, bindings: [headersBinding] });
    expect(ex).toContain('type: ExchangeType.Headers,');
    expect(ex).toContain('await channel.QueueBindAsync(');
    expect(ex).toContain('["version"] = 2,');
  });

  it('DLX vinda de policy não é emitida; o comentário da policy aparece', () => {
    const fromPolicy = queue({ arguments: { 'x-queue-type': 'classic' }, policy: 'demo-dlx.orders', deadLetterExchange: 'orders.dlx' });
    for (const language of CODEGEN_LANGUAGES) {
      const code = gen(language, { kind: 'queue', queue: fromPolicy, bindings: [] }, { policy: 'POLICY-NOTE' });
      expect(code).not.toContain('orders.dlx');
      expect(code).toContain('POLICY-NOTE');
    }
  });

  it('escapa aspas e barras nos nomes', () => {
    const odd = queue({ name: `we'ird "q" \\ name`, arguments: {} });
    expect(gen('node', { kind: 'queue', queue: odd, bindings: [] })).toContain(`'we\\'ird "q" \\\\ name'`);
    expect(gen('python', { kind: 'queue', queue: odd, bindings: [] })).toContain(`'we\\'ird "q" \\\\ name'`);
    for (const language of ['java', 'go', 'dotnet'] as const) {
      expect(gen(language, { kind: 'queue', queue: odd, bindings: [] })).toContain(`"we'ird \\"q\\" \\\\ name"`);
    }
  });

  it('booleanos e textos ficam com o tipo certo', () => {
    const sac = queue({ arguments: { 'x-single-active-consumer': true, 'x-overflow': 'reject-publish' } });
    expect(gen('python', { kind: 'queue', queue: sac, bindings: [] })).toContain("'x-single-active-consumer': True,");
    expect(gen('go', { kind: 'queue', queue: sac, bindings: [] })).toContain('"x-single-active-consumer": true,');
    expect(gen('dotnet', { kind: 'queue', queue: sac, bindings: [] })).toContain('["x-overflow"] = "reject-publish",');
  });
});

describe('values', () => {
  it('aspas e identificadores', () => {
    expect(doubleQuoted('a"b\\c\nd')).toBe('"a\\"b\\\\c\\nd"');
    expect(singleQuoted(`it's "x"`)).toBe(`'it\\'s "x"'`);
    expect(identifier('orders.dlq-1', 'Queue')).toBe('ordersDlq1Queue');
    expect(identifier('1st', 'Queue')).toBe('_1stQueue');
  });
});
