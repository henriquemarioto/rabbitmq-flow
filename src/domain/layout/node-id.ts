/** `client`: aplicação real conectada ao broker (só leitura, não é criada pelo dashboard). */
export const NODE_KINDS = ['producer', 'exchange', 'queue', 'consumer', 'client'] as const;
export type NodeKind = (typeof NODE_KINDS)[number];

const SEPARATOR = ':';

/** Id de um nó do canvas: "<tipo>:<nome ou id>". Compartilhado entre layout salvo e grafo. */
export const nodeId = (kind: NodeKind, key: string): string => `${kind}${SEPARATOR}${key}`;

export function parseNodeId(id: string): { kind: NodeKind; key: string } {
  const index = id.indexOf(SEPARATOR);
  return { kind: id.slice(0, index) as NodeKind, key: id.slice(index + 1) };
}
