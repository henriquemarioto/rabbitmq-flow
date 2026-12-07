import { appRoute, readBody, readQuery } from '@/server/http/route-handler';
import { confirmQuerySchema, connectionIdParam, connectionPatchSchema } from '@/shared/api/schemas';

export const PATCH = appRoute<{ id: string }>(async ({ app, params, request }) =>
  app.connections.update(connectionIdParam.parse(params).id, await readBody(request, connectionPatchSchema)),
);

/** Apagar exige `?confirm=<nome da conexão>`. */
export const DELETE = appRoute<{ id: string }>(({ app, params, request }) =>
  app.connections.delete(connectionIdParam.parse(params).id, readQuery(request, confirmQuerySchema).confirm),
);
