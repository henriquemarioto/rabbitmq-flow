import type { Position } from './layout';
import type { NodeKind } from './node-id';

/** Colunas do canvas, na ordem do fluxo: producers → exchanges → filas → consumers (aplicações reais ficam com os consumers). */
export const COLUMN_X: Record<NodeKind, number> = { producer: 0, exchange: 420, queue: 840, consumer: 1260, client: 1260 };

/** Distância horizontal entre colunas vizinhas. */
export const COLUMN_GAP = COLUMN_X.exchange - COLUMN_X.producer;

/**
 * Altura de uma linha da grade: o card mais alto (fila com tags, ~240px) + folga para os rótulos das arestas.
 * Aceita linhas fracionárias (ex.: 0.5 para centralizar entre duas linhas).
 */
export const ROW_HEIGHT = 280;

export const rowY = (row: number): number => Math.round(row * ROW_HEIGHT);

export const gridPosition = (column: NodeKind, row: number): Position => ({ x: COLUMN_X[column], y: rowY(row) });
