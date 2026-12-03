import { readQuery, route } from '@/server/http/route-handler';
import { peekQuerySchema } from '@/shared/api/schemas';

// Espiar faz get + requeue: altera a fila (redelivered), então conta como escrita (perfil e auditoria).
export const GET = route<{ name: string }>(
  ({ app, params, request }) => app.queues.peek(params.name, readQuery(request, peekQuerySchema).count),
  { writes: true },
);
