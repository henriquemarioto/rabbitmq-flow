import { queueAlerts, stringifyArguments, type Exchange, type Queue } from '@/domain/broker';
import { COLUMN_GAP, gridPosition, nodeId, ROW_HEIGHT, type NodeKind, type Position } from '@/domain/layout';
import type { MessageKey } from '@/i18n';
import type { Topology } from '@/shared/contracts';
import { HANDLES } from './connection-rules';
import { alternateEdgeId, bindingEdgeId } from './routing-highlight';
import type { EdgeLink, FlowEdge, PlaygroundNode } from './graph-types';
import { summarizeHeaders } from './headers-text';
import { classifyQueues } from './queue-roles';
import { COLORS, NODE_COLORS } from './theme';


/**
 * Converte a topologia em nós do React Flow.
 * Nós já existentes mantêm posição/seleção locais (o usuário pode estar arrastando).
 */
export function buildNodes(topology: Topology, previous: readonly PlaygroundNode[]): PlaygroundNode[] {
  const previousById = new Map(previous.map((node) => [node.id, node]));
  const rowByKind: Record<NodeKind, number> = { producer: 0, exchange: 0, queue: 0, consumer: 0, client: 0 };
  const roles = classifyQueues(topology);
  const managedExchanges = new Set(topology.managed.exchanges);
  const managedQueues = new Set(topology.managed.queues);

  // Posições já tomadas (nós na tela e layout salvo): nós novos sem posição salva não caem em cima delas.
  const occupied: Position[] = [...previous.map((node) => node.position), ...Object.values(topology.layout)];
  const isFree = (position: Position) => !occupied.some((other) => overlaps(position, other));

  const place = <N extends PlaygroundNode>(kind: NodeKind, key: string, data: N['data']): N => {
    const id = nodeId(kind, key);
    const existing = previousById.get(id);
    if (existing) return { ...existing, data } as N;
    const saved = topology.layout[id];
    if (saved) return { id, type: kind, position: saved, data } as N;
    // Aplicações reais dividem a coluna com os consumers simulados (vêm logo abaixo deles).
    const column = kind === 'client' ? 'consumer' : kind;
    let position = gridPosition(kind, rowByKind[column]++);
    while (!isFree(position)) position = gridPosition(kind, rowByKind[column]++);
    occupied.push(position);
    return { id, type: kind, position, data } as N;
  };

  return [
    ...topology.producers.map((producer) => place('producer', producer.id, { producer })),
    ...topology.exchanges.map((exchange) => place('exchange', exchange.name, { exchange, managed: managedExchanges.has(exchange.name) })),
    ...topology.queues.map((queue) => {
      const role = roles.get(queue.name) ?? 'main';
      const alerts = queueAlerts(queue, { deadLetter: role === 'deadLetter' });
      return place('queue', queue.name, { queue, role, managed: managedQueues.has(queue.name), alerts });
    }),
    ...topology.consumers.map((consumer) => place('consumer', consumer.id, { consumer })),
    ...topology.clients.map((client) => ({ ...place('client', client.id, { client }), deletable: false, connectable: false })),
  ];
}

/** Dois cards se sobrepõem se estão na mesma coluna e a menos de uma linha de distância. */
const overlaps = (a: Position, b: Position) => Math.abs(a.x - b.x) < COLUMN_GAP * 0.75 && Math.abs(a.y - b.y) < ROW_HEIGHT * 0.9;

/**
 * Converte publicações, bindings, consumo, DLX e alternate exchanges em arestas.
 * Regra de cor: a aresta herda a cor do nó de origem (exceto DLX em vermelho e consumer parado em cinza).
 */
/** Tradutor dos rótulos das arestas (o padrão devolve a chave, útil em testes). */
export type LabelTranslator = (key: MessageKey) => string;

export function buildEdges(topology: Topology, previous: readonly FlowEdge[], t: LabelTranslator = (key) => key): FlowEdge[] {
  const exchanges = new Map(topology.exchanges.map((e) => [e.name, e]));
  const queues = new Map(topology.queues.map((q) => [q.name, q]));
  const nodeIds = new Set([
    ...topology.producers.map((p) => nodeId('producer', p.id)),
    ...topology.exchanges.map((e) => nodeId('exchange', e.name)),
    ...topology.queues.map((q) => nodeId('queue', q.name)),
    ...topology.consumers.map((c) => nodeId('consumer', c.id)),
    ...topology.clients.map((c) => nodeId('client', c.id)),
  ]);
  const selected = new Set(previous.filter((e) => e.selected).map((e) => e.id));
  const edges: FlowEdge[] = [];

  const add = (edge: Omit<FlowEdge, 'type' | 'data' | 'deletable'>, data: { link: EdgeLink; color: string; label: string; active: boolean; dashed?: boolean }) => {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return;
    edges.push({
      ...edge,
      type: 'flow',
      // Consumo de aplicações reais é só leitura.
      deletable: data.link.kind !== 'client',
      selected: selected.has(edge.id),
      data: { dashed: false, ...data },
    });
  };

  for (const p of topology.producers) {
    if (!p.target) continue;
    const toQueue = p.target.type === 'queue';
    add(
      { id: `pub:${p.id}`, source: nodeId('producer', p.id), target: nodeId(p.target.type, p.target.name), targetHandle: HANDLES.in },
      { link: { kind: 'publish', producerId: p.id }, color: COLORS.orange, active: p.running, label: publishLabel(p, toQueue ? undefined : exchanges.get(p.target.name)) },
    );
  }

  for (const b of topology.bindings) {
    const source = exchanges.get(b.source);
    const destinationQueue = b.destinationType === 'queue' ? queues.get(b.destination) : undefined;
    const destinationExchange = b.destinationType === 'exchange' ? exchanges.get(b.destination) : undefined;
    const flowing = (source?.rateIn ?? 0) > 0 && ((destinationQueue?.ratePublish ?? 0) > 0 || (destinationExchange?.rateIn ?? 0) > 0);
    add(
      {
        id: bindingEdgeId(b.source, b.destinationType, b.destination, b.propertiesKey),
        source: nodeId('exchange', b.source),
        target: nodeId(b.destinationType, b.destination),
        sourceHandle: HANDLES.out,
        targetHandle: HANDLES.in,
      },
      { link: { kind: 'binding', binding: b }, color: NODE_COLORS.exchange, active: flowing, label: bindingLabel(source, b.routingKey, b.arguments, t) },
    );
  }

  for (const c of topology.consumers) {
    if (!c.queue) continue;
    const queue = queues.get(c.queue);
    const busy = (queue?.rateDeliver ?? 0) > 0 || (queue?.unacked ?? 0) > 0;
    add(
      { id: `cons:${c.id}`, source: nodeId('queue', c.queue), target: nodeId('consumer', c.id), sourceHandle: HANDLES.out },
      {
        link: { kind: 'consume', consumerId: c.id },
        color: c.active ? COLORS.green : COLORS.gray,
        active: c.active && busy,
        label: c.active ? `prefetch ${c.prefetch}` : t('edge.stopped'),
      },
    );
  }

  for (const app of topology.clients) {
    for (const use of app.consumes) {
      const queue = queues.get(use.queue);
      add(
        { id: `client:${app.id}|${use.queue}`, source: nodeId('queue', use.queue), target: nodeId('client', app.id), sourceHandle: HANDLES.out, targetHandle: HANDLES.in },
        {
          link: { kind: 'client', clientId: app.id, queue: use.queue },
          color: COLORS.pink,
          active: (queue?.rateDeliver ?? 0) > 0 || (queue?.unacked ?? 0) > 0,
          label: `${use.consumers}× · prefetch ${use.prefetch || '∞'}`,
        },
      );
    }
  }

  for (const q of topology.queues) {
    if (!q.deadLetterExchange) continue;
    add(
      { id: `dlx:${q.name}`, source: nodeId('queue', q.name), target: nodeId('exchange', q.deadLetterExchange), sourceHandle: HANDLES.deadLetter, targetHandle: HANDLES.in },
      {
        link: { kind: 'deadLetter', queue: q.name },
        color: COLORS.red,
        dashed: true,
        active: (exchanges.get(q.deadLetterExchange)?.rateIn ?? 0) > 0,
        label: deadLetterLabel(q),
      },
    );
  }

  for (const e of topology.exchanges) {
    if (!e.alternateExchange) continue;
    add(
      { id: alternateEdgeId(e.name), source: nodeId('exchange', e.name), target: nodeId('exchange', e.alternateExchange), sourceHandle: HANDLES.alternate, targetHandle: HANDLES.in },
      { link: { kind: 'alternate', exchange: e.name }, color: NODE_COLORS.exchange, dashed: true, active: false, label: 'alternate' },
    );
  }

  return edges;
}

function publishLabel(p: Topology['producers'][number], exchange: Exchange | undefined): string {
  if (!exchange) return 'default exchange';
  if (exchange.type === 'fanout') return '';
  if (exchange.type === 'headers') return Object.keys(p.headers).length ? `headers: ${summarizeHeaders(p.headers).replace(/^all: /, '')}` : '';
  return p.routingKey ? `rk: ${p.routingKey}` : '';
}

function bindingLabel(source: Exchange | undefined, routingKey: string, args: Record<string, unknown>, t: LabelTranslator): string {
  if (source?.type === 'headers') return summarizeHeaders(stringifyArguments(args));
  if (source?.type === 'fanout') return '';
  return routingKey === '' ? t('common.emptyValue') : routingKey;
}

function deadLetterLabel(q: Queue): string {
  const ttl = q.messageTtl ? ` · TTL ${q.messageTtl}ms` : '';
  const rk = q.deadLetterRoutingKey ? ` · rk ${q.deadLetterRoutingKey}` : '';
  return `DLX${ttl}${rk}`;
}
