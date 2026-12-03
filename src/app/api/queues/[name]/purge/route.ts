import { readQuery, route } from '@/server/http/route-handler';
import { confirmQuerySchema } from '@/shared/api/schemas';

export const POST = route<{ name: string }>(({ app, params, request }) =>
  app.queues.purge(params.name, readQuery(request, confirmQuerySchema).confirm ?? null),
);
