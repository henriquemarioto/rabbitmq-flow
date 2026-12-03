import type { FlowEdge, PlaygroundNode } from './graph-types';

export type Selection = { type: 'node'; node: PlaygroundNode } | { type: 'edge'; edge: FlowEdge };

/** Um único nó, ou uma única aresta (sem nós), selecionado. */
export function getSelection(nodes: readonly PlaygroundNode[], edges: readonly FlowEdge[]): Selection | null {
  const selectedNodes = nodes.filter((n) => n.selected);
  const selectedEdges = edges.filter((e) => e.selected);
  if (selectedNodes.length === 1 && selectedNodes[0]) return { type: 'node', node: selectedNodes[0] };
  if (selectedNodes.length === 0 && selectedEdges.length === 1 && selectedEdges[0]) return { type: 'edge', edge: selectedEdges[0] };
  return null;
}
