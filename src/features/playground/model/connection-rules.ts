import { parseNodeId } from '@/domain/layout';

export interface ConnectionAttempt {
  source: string;
  target: string;
  sourceHandle?: string | null;
}

export const HANDLES = { in: 'in', out: 'out', deadLetter: 'dlx', alternate: 'ae' } as const;

/**
 * Conexões permitidas no canvas:
 * producer → exchange|fila · exchange → fila|exchange · fila → consumer · fila (dlx) → exchange.
 */
export function isValidConnection({ source, target, sourceHandle }: ConnectionAttempt): boolean {
  if (source === target) return false;
  const from = parseNodeId(source).kind;
  const to = parseNodeId(target).kind;
  switch (from) {
    case 'producer':
      return to === 'exchange' || to === 'queue';
    case 'exchange':
      return to === 'queue' || to === 'exchange';
    case 'queue':
      return sourceHandle === HANDLES.deadLetter ? to === 'exchange' : to === 'consumer';
    default:
      return false;
  }
}
