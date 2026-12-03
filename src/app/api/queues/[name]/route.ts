import { readQuery, route } from '@/server/http/route-handler';
import { confirmQuerySchema } from '@/shared/api/schemas';

export const DELETE = route<{ name: string }>(({ app, params, request }) =>
  app.queues.delete(params.name, readQuery(request, confirmQuerySchema).confirm ?? null),
);
