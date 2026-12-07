import { describe, expect, it } from 'vitest';
import type { PeekedMessage } from '@/domain/broker';
import { canRepublish, groupByDeath, headerLines, ndjsonFileName, parseHeaderLines, prettyPayload, republishDraft, searchMessages, toNdjson } from './message-browser';

const message = (extra: Partial<PeekedMessage> = {}): PeekedMessage => ({
  payload: '{"id":1}',
  payloadEncoding: 'string',
  payloadBytes: 8,
  truncated: false,
  routingKey: 'order.created',
  exchange: 'orders',
  redelivered: false,
  deaths: [],
  headers: {},
  properties: { contentType: null, deliveryMode: 2, priority: null, messageId: null, correlationId: null, timestamp: null, type: null, appId: null, expiration: null },
  ...extra,
});

describe('prettyPayload', () => {
  it('indenta JSON e mantém texto comum', () => {
    expect(prettyPayload(message())).toBe('{\n  "id": 1\n}');
    expect(prettyPayload(message({ payload: 'hello' }))).toBe('hello');
    expect(prettyPayload(message({ payload: '{broken' }))).toBe('{broken');
    expect(prettyPayload(message({ payload: 'e30=', payloadEncoding: 'base64' }))).toBe('e30=');
  });
});

describe('searchMessages', () => {
  const list = [message({ headers: { tenant: 'ACME' } }), message({ payload: 'other', routingKey: 'x', exchange: 'y' })];
  it('busca em headers, conteúdo, routing key e exchange, sem diferenciar maiúsculas', () => {
    expect(searchMessages(list, 'acme')).toHaveLength(1);
    expect(searchMessages(list, 'ORDER.CREATED')).toHaveLength(1);
    expect(searchMessages(list, 'OTHER')).toHaveLength(1);
    expect(searchMessages(list, '  ')).toHaveLength(2);
  });
});

describe('groupByDeath', () => {
  it('agrupa pela morte mais recente (motivo + fila)', () => {
    const groups = groupByDeath([
      message({ deaths: [{ reason: 'rejected', queue: 'orders', count: 1 }] }),
      message({ deaths: [{ reason: 'expired', queue: 'orders.wait', count: 2 }, { reason: 'rejected', queue: 'orders', count: 1 }] }),
      message({ deaths: [{ reason: 'rejected', queue: 'orders', count: 3 }] }),
      message(),
      message({ deaths: [{ reason: 'weird', queue: 'q', count: 1 }] }),
    ]);
    expect(groups.map((g) => [g.key, g.messages.length])).toEqual([
      ['rejected|orders', 2],
      ['expired|orders.wait', 1],
      ['none|', 1],
      ['other|q', 1],
    ]);
    expect(groups[2]?.queue).toBeNull();
  });
});

describe('toNdjson', () => {
  it('uma linha JSON válida por mensagem', () => {
    const text = toNdjson([message(), message({ payload: 'line\nbreak' })]);
    const lines = text.trimEnd().split('\n');
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[1] ?? '')).toMatchObject({ payload: 'line\nbreak', routingKey: 'order.created', properties: { deliveryMode: 2 } });
    expect(text.endsWith('\n')).toBe(true);
  });
});

describe('republishDraft', () => {
  it('remove o histórico de dead-letter, marca a cópia e sugere a fila de origem', () => {
    const draft = republishDraft(
      message({
        exchange: 'orders.dlx',
        deaths: [{ reason: 'rejected', queue: 'orders', count: 1 }],
        headers: {
          'x-death': [{}],
          'x-first-death-queue': 'orders',
          'x-last-death-reason': 'rejected',
          'x-flow-moved-from': 'orders.dlq',
          tenant: 'acme',
          attempt: 3,
          tags: ['a', 'b'],
        },
      }),
    );
    expect(draft.headers).toEqual({ tenant: 'acme', attempt: '3', tags: '["a","b"]', 'x-flow-republished': 'true' });
    expect(draft.nonStringHeaders).toEqual(['attempt', 'tags']);
    expect(draft.target).toEqual({ type: 'queue', name: 'orders' });
    expect(draft.persistent).toBe(true);
  });

  it('sem x-death, usa a exchange original; na default exchange, a fila da routing key', () => {
    expect(republishDraft(message()).target).toEqual({ type: 'exchange', name: 'orders' });
    expect(republishDraft(message({ exchange: '', routingKey: 'jobs' })).target).toEqual({ type: 'queue', name: 'jobs' });
    expect(republishDraft(message({ properties: { ...message().properties, deliveryMode: 1 } })).persistent).toBe(false);
  });
});

describe('canRepublish', () => {
  it('recusa conteúdo binário ou cortado', () => {
    expect(canRepublish(message())).toEqual({ ok: true });
    expect(canRepublish(message({ payloadEncoding: 'base64' }))).toEqual({ ok: false, reason: 'browser.binary' });
    expect(canRepublish(message({ truncated: true }))).toEqual({ ok: false, reason: 'browser.truncated' });
  });
});

describe('ndjsonFileName', () => {
  it('nome seguro com data', () => {
    expect(ndjsonFileName('orders/dlq', new Date('2026-01-02T03:04:05.678Z'))).toBe('orders_dlq-2026-01-02T03-04-05-678Z.ndjson');
  });
});

describe('headerLines / parseHeaderLines', () => {
  it('ida e volta, com vírgulas e = nos valores', () => {
    const headers = { tags: '["a","b"]', expr: 'a=b', plain: 'x' };
    expect(parseHeaderLines(headerLines(headers))).toEqual(headers);
    expect(parseHeaderLines('\n=semchave\nsemigual\n k = v ')).toEqual({ k: 'v' });
  });
});
