import { appRoute, readBody } from '@/server/http/route-handler';
import { activateSchema, connectionIdParam } from '@/shared/api/schemas';

export const POST = appRoute<{ id: string }>(async ({ app, params, request }) =>
  app.connections.activate(connectionIdParam.parse(params).id, (await readBody(request, activateSchema)).vhost),
);
