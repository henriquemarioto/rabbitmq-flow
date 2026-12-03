export interface Position {
  x: number;
  y: number;
}

/** Posições dos nós no canvas, indexadas pelo id do nó (ver `node-id`). */
export type Layout = Record<string, Position>;
