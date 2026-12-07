import type { RoutingResult } from '@/domain/broker';
import { nodeId } from '@/domain/layout';
import type { FlowEdge, PlaygroundNode } from './graph-types';

/** Nós e arestas do caminho de uma mensagem no canvas. */
export interface RoutingHighlight {
  nodes: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

/** Ids de aresta usados por `buildEdges` (binding e alternate exchange). */
export const bindingEdgeId = (source: string, destinationType: string, destination: string, propertiesKey: string) =>
  `bind:${source}|${destinationType}|${destination}|${propertiesKey}`;
export const alternateEdgeId = (exchange: string) => `ae:${exchange}`;

/** Converte o resultado do testador em ids do canvas (a default exchange não tem nó). */
export function highlightFromRouting(result: Pick<RoutingResult, 'queues' | 'steps'>, exchange: string): RoutingHighlight {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  if (exchange) nodes.add(nodeId('exchange', exchange));
  for (const step of result.steps) {
    if (step.from) nodes.add(nodeId('exchange', step.from));
    nodes.add(nodeId(step.toType, step.to));
    if (step.via === 'binding' && step.propertiesKey !== undefined) edges.add(bindingEdgeId(step.from, step.toType, step.to, step.propertiesKey));
    if (step.via === 'alternate') edges.add(alternateEdgeId(step.from));
  }
  for (const queue of result.queues) nodes.add(nodeId('queue', queue));
  return { nodes, edges };
}

/** Destaca o caminho e esmaece o resto (classe CSS no nó; o estado do React Flow não muda). */
export function applyNodeHighlight(nodes: PlaygroundNode[], highlight: RoutingHighlight | null): PlaygroundNode[] {
  if (!highlight) return nodes;
  return nodes.map((node) => ({ ...node, className: highlight.nodes.has(node.id) ? 'route-hit' : 'route-dim' }));
}

/** Arestas do caminho ganham partículas (como tráfego); as demais ficam esmaecidas. */
export function applyEdgeHighlight(edges: FlowEdge[], highlight: RoutingHighlight | null): FlowEdge[] {
  if (!highlight) return edges;
  return edges.map((edge) => {
    const hit = highlight.edges.has(edge.id);
    if (!edge.data) return edge;
    return { ...edge, className: hit ? 'route-hit' : 'route-dim', data: { ...edge.data, route: hit ? 'hit' : 'dim', active: hit || edge.data.active } };
  });
}
