import type { MoveTarget } from '@/domain/broker';
import { readBody, readQuery, route } from '@/server/http/route-handler';
import { confirmQuerySchema, moveMessagesSchema } from '@/shared/api/schemas';

/** Move mensagens da fila (ex.: reprocessar uma DLQ). Exige `?confirm=<nome da fila>`. */
export const POST = route<{ name: string }>(async ({ conn, params, request }) => {
  const { confirm } = readQuery(request, confirmQuerySchema);
  const body = await readBody(request, moveMessagesSchema);
  const target: MoveTarget = body.target === 'queue' ? { type: 'queue', queue: body.queue! } : { type: 'original' };
  return conn.mover.move(params.name, target, body.max, confirm ?? null);
});
