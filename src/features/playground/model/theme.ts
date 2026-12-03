import type { NodeKind } from '@/domain/layout';
import { HANDLES } from './connection-rules';

/** Cores do canvas (SVG precisa de valores concretos); espelham os tokens de globals.css. */
export const COLORS = {
  ink: '#0f0f0f',
  paper: '#fff6e5',
  orange: '#ff7a1a',
  yellow: '#ffd23f',
  green: '#1fbf6a',
  red: '#ff4d52',
  cyan: '#67e8f9',
  violet: '#b69cff',
  pink: '#ff9ecf',
  /** Escuro o bastante para contrastar com o fundo creme (`paper`). */
  gray: '#6f685c',
} as const;

export const NODE_COLORS: Record<NodeKind, string> = {
  producer: COLORS.orange,
  exchange: COLORS.yellow,
  queue: COLORS.cyan,
  consumer: COLORS.green,
  client: COLORS.pink,
};

/** Cor de uma porta de saída — e de tudo que nasce nela (arestas, linha de conexão). */
export function outputColor(kind: NodeKind, handleId: string | null | undefined): string {
  if (kind === 'queue') return handleId === HANDLES.deadLetter ? COLORS.red : COLORS.green;
  return NODE_COLORS[kind];
}
