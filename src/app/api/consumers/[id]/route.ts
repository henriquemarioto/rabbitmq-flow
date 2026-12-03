import { readBody, route } from '@/server/http/route-handler';
import { consumerPatchSchema } from '@/shared/api/schemas';

export const PATCH = route<{ id: string }>(async ({ app, params, request }) =>
  app.consumers.update(params.id, await readBody(request, consumerPatchSchema)),
);

export const DELETE = route<{ id: string }>(({ app, params }) => app.consumers.delete(params.id));
