import { readQuery, route } from '@/server/http/route-handler';
import { peekQuerySchema } from '@/shared/api/schemas';

export const GET = route<{ name: string }>(({ app, params, request }) =>
  app.queues.peek(params.name, readQuery(request, peekQuerySchema).count),
);
