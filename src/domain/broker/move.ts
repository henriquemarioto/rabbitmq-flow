import type { DeathRecord } from './message';

/**
 * Para onde mover mensagens de uma fila (tipicamente uma DLQ):
 * - `original`: de volta à fila onde a mensagem morreu (entrada mais recente do `x-death`);
 * - `queue`: para uma fila escolhida.
 *
 * As mensagens são publicadas pela default exchange direto na fila de destino. Republicar
 * na exchange original entregaria cópias a todas as outras filas ligadas a ela (fanout/topic).
 */
export type MoveTarget = { type: 'original' } | { type: 'queue'; queue: string };

export interface MoveResult {
  /** Publicadas no destino (confirmadas pelo broker) e removidas da origem. */
  moved: number;
  /** Sem destino possível (sem `x-death`, destino protegido ou igual à origem): ficam na origem. */
  skipped: number;
  /** O broker não conseguiu rotear (fila de destino não existe): ficam na origem. */
  returned: number;
}

export const MOVE_LIMIT = { min: 1, max: 10_000 } as const;

/** Header adicionado a cada mensagem movida (rastreabilidade). */
export const MOVED_FROM_HEADER = 'x-flow-moved-from';

/** Fila de destino de uma mensagem, ou `null` se ela deve ficar na origem. */
export function moveDestination(target: MoveTarget, deaths: readonly DeathRecord[], source: string): string | null {
  const destination = target.type === 'queue' ? target.queue : (deaths[0]?.queue ?? null);
  if (!destination || destination === source) return null;
  return destination;
}
