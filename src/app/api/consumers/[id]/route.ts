import { readBody, route } from '@/server/http/route-handler';
import { consumerPatchSchema } from '@/shared/api/schemas';

export const PATCH = route<{ id: string }>(async ({ conn, params, request }) =>
  conn.consumers.update(params.id, await readBody(request, consumerPatchSchema)),
);

export const DELETE = route<{ id: string }>(({ conn, params }) => conn.consumers.delete(params.id));
