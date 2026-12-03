import { deadLetterNamesFor } from '@/domain/broker';
import { COLUMN_GAP, ROW_HEIGHT, nodeId, type Layout, type Position } from '@/domain/layout';

/** Posiciona a DLX abaixo da fila e a DLQ ao lado dela. */
export function deadLetterLayout(queue: string, origin: Position): Layout {
  const names = deadLetterNamesFor(queue);
  return {
    [nodeId('exchange', names.exchange)]: { x: origin.x, y: origin.y + ROW_HEIGHT },
    [nodeId('queue', names.queue)]: { x: origin.x + COLUMN_GAP, y: origin.y + ROW_HEIGHT },
  };
}
