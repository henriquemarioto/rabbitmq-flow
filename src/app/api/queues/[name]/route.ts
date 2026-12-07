import { readQuery, route } from '@/server/http/route-handler';
import { confirmQuerySchema } from '@/shared/api/schemas';

export const DELETE = route<{ name: string }>(({ conn, params, request }) =>
  conn.queues.delete(params.name, readQuery(request, confirmQuerySchema).confirm ?? null),
);
