import { readBody, route } from '@/server/http/route-handler';
import { producerPatchSchema } from '@/shared/api/schemas';

export const PATCH = route<{ id: string }>(async ({ app, params, request }) =>
  app.producers.update(params.id, await readBody(request, producerPatchSchema)),
);

export const DELETE = route<{ id: string }>(({ app, params }) => app.producers.delete(params.id));
