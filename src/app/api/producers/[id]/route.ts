import { readBody, route } from '@/server/http/route-handler';
import { producerPatchSchema } from '@/shared/api/schemas';

export const PATCH = route<{ id: string }>(async ({ conn, params, request }) =>
  conn.producers.update(params.id, await readBody(request, producerPatchSchema)),
);

export const DELETE = route<{ id: string }>(({ conn, params }) => conn.producers.delete(params.id));
