import { describe, expect, it } from 'vitest';
import type { RoutingStep } from '@/domain/broker';
import type { FlowEdge, PlaygroundNode } from './graph-types';
import { applyEdgeHighlight, applyNodeHighlight, highlightFromRouting } from './routing-highlight';

const steps: RoutingStep[] = [
  { from: 'in', to: 'mid', toType: 'exchange', via: 'binding', bindingKey: '', propertiesKey: '~' },
  { from: 'mid', to: 'ae', toType: 'exchange', via: 'alternate' },
  { from: 'ae', to: 'q', toType: 'queue', via: 'binding', bindingKey: 'k', propertiesKey: 'k' },
];

describe('highlightFromRouting', () => {
  it('marca exchanges, filas, bindings (por propertiesKey) e alternate exchanges', () => {
    const { nodes, edges } = highlightFromRouting({ queues: ['q'], steps }, 'in');
    expect([...nodes].sort()).toEqual(['exchange:ae', 'exchange:in', 'exchange:mid', 'queue:q']);
    expect([...edges].sort()).toEqual(['ae:mid', 'bind:ae|queue|q|k', 'bind:in|exchange|mid|~']);
  });

  it('default exchange não tem nó nem aresta', () => {
    const { nodes, edges } = highlightFromRouting({ queues: ['orders'], steps: [{ from: '', to: 'orders', toType: 'queue', via: 'default' }] }, '');
    expect([...nodes]).toEqual(['queue:orders']);
    expect(edges.size).toBe(0);
  });

  it('sem destaque, nós e arestas ficam iguais', () => {
    const nodes = [{ id: 'queue:q' }] as PlaygroundNode[];
    expect(applyNodeHighlight(nodes, null)).toBe(nodes);
  });

  it('esmaece o que está fora do caminho e anima o caminho', () => {
    const highlight = highlightFromRouting({ queues: ['q'], steps }, 'in');
    const nodes = applyNodeHighlight([{ id: 'queue:q' }, { id: 'queue:other' }] as PlaygroundNode[], highlight);
    expect(nodes.map((n) => n.className)).toEqual(['route-hit', 'route-dim']);
    const data = { link: { kind: 'alternate', exchange: 'mid' }, color: '#000', dashed: true, active: false, label: '' } as const;
    const edges = applyEdgeHighlight(
      [
        { id: 'ae:mid', source: 'a', target: 'b', data },
        { id: 'ae:x', source: 'a', target: 'b', data },
      ] as FlowEdge[],
      highlight,
    );
    expect(edges.map((e) => [e.data?.route, e.data?.active])).toEqual([
      ['hit', true],
      ['dim', false],
    ]);
  });
});
