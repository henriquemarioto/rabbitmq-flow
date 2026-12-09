import { describe, expect, it } from 'vitest';
import type { Topology } from '@/shared/contracts';
import { topologyDefaults } from '@/test/fakes';
import { isValidConnection } from './connection-rules';
import { buildEdges, buildNodes } from './graph';
import { COLORS, outputColor } from './theme';

const queue = (name: string, extra: Partial<Topology['queues'][number]> = {}): Topology['queues'][number] => ({
  name,
  type: 'classic',
  state: 'running',
  durable: true,
  autoDelete: false,
  exclusive: false,
  arguments: {},
  policy: null,
  deadLetterExchange: null,
  deadLetterRoutingKey: null,
  messageTtl: null,
  maxLength: null,
  ready: 0,
  unacked: 0,
  messages: 0,
  consumers: 0,
  ratePublish: 0,
  rateDeliver: 0,
  rateAck: 0,
  rateRedeliver: 0,
  ...extra,
});

const topology: Topology = {
  exchanges: [{ name: 'pag.dlx', type: 'fanout', durable: true, autoDelete: false, internal: false, alternateExchange: null, arguments: {}, rateIn: 0, rateOut: 0 }],
  queues: [queue('pag', { deadLetterExchange: 'pag.dlx' }), queue('pag.dlq')],
  bindings: [{ source: 'pag.dlx', destination: 'pag.dlq', destinationType: 'queue', routingKey: '', arguments: {}, propertiesKey: '~' }],
  producers: [],
  consumers: [],
  layout: { 'queue:pag': { x: 10, y: 20 } },
  connected: true,
  ...topologyDefaults,
};

describe('graph', () => {
  it('nós sem posição salva não caem em cima de posições ocupadas', () => {
    // pag.dlq sem layout iria para a linha 1 da coluna de filas, mas a linha 0 está ocupada por "pag" (salvo)
    // e a linha 1 pelo nó salvo de outro recurso
    const crowded: Topology = { ...topology, layout: { 'queue:pag': { x: 840, y: 0 }, 'exchange:pag.dlx': { x: 840, y: 280 } } };
    const nodes = buildNodes(crowded, []);
    const dlq = nodes.find((n) => n.id === 'queue:pag.dlq')!;
    expect(dlq.position).toEqual({ x: 840, y: 560 });
  });

  it('aplicações reais viram nós só leitura com arestas fila → aplicação', () => {
    const withClients: Topology = {
      ...topology,
      clients: [
        {
          id: 'name:billing',
          name: 'billing',
          hosts: ['10.0.0.1'],
          user: 'svc',
          product: null,
          connections: 1,
          publishRate: 0,
          consumes: [{ queue: 'pag', consumers: 2, prefetch: 10, manualAck: true }, { queue: 'missing', consumers: 1, prefetch: 0, manualAck: false }],
        },
      ],
    };
    const node = buildNodes(withClients, []).find((n) => n.id === 'client:name:billing');
    expect(node).toMatchObject({ type: 'client', deletable: false, connectable: false });
    const edges = buildEdges(withClients, []).filter((e) => e.data?.link.kind === 'client');
    expect(edges.map((e) => [e.source, e.target, e.deletable, e.data?.label])).toEqual([['queue:pag', 'client:name:billing', false, '2× · prefetch 10']]);
    // nada se conecta a uma aplicação real
    expect(isValidConnection({ source: 'queue:pag', target: 'client:name:billing', sourceHandle: 'out' })).toBe(false);
  });

  it('usa o layout salvo e marca o papel das filas', () => {
    const nodes = buildNodes(topology, []);
    expect(nodes.find((n) => n.id === 'queue:pag.dlq')?.data).toMatchObject({ role: 'deadLetter' });
    expect(nodes.find((n) => n.id === 'queue:pag')?.position).toEqual({ x: 10, y: 20 });
  });

  it('gera arestas de binding e dead-letter', () => {
    const kinds = buildEdges(topology, []).map((e) => e.data?.link.kind);
    expect(kinds.sort()).toEqual(['binding', 'deadLetter']);
  });

  it('valida conexões permitidas', () => {
    expect(isValidConnection({ source: 'producer:1', target: 'exchange:x' })).toBe(true);
    expect(isValidConnection({ source: 'queue:q', target: 'consumer:1' })).toBe(true);
    expect(isValidConnection({ source: 'queue:q', target: 'exchange:x', sourceHandle: 'dlx' })).toBe(true);
    expect(isValidConnection({ source: 'consumer:1', target: 'queue:q' })).toBe(false);
    expect(isValidConnection({ source: 'queue:q', target: 'queue:q' })).toBe(false);
  });

  it('nada é desenhado em preto chapado (se camuflaria com as bordas/fundo)', () => {
    expect(buildEdges(topology, []).every((e) => e.data?.color !== COLORS.ink)).toBe(true);
    for (const kind of ['producer', 'exchange', 'queue', 'consumer'] as const) {
      for (const handle of ['out', 'dlx', 'ae']) expect(outputColor(kind, handle)).not.toBe(COLORS.ink);
    }
  });

  it('porta de DLX da fila é vermelha; saída normal é verde', () => {
    expect(outputColor('queue', 'dlx')).toBe(COLORS.red);
    expect(outputColor('queue', 'out')).toBe(COLORS.green);
  });
});
