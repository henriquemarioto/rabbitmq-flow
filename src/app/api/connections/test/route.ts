import { appRoute, readBody } from '@/server/http/route-handler';
import { connectionTestSchema } from '@/shared/api/schemas';

/** POST (escrita declarada): só admins testam conexões, e cada teste fica na auditoria (sem o corpo). */
export const POST = appRoute(async ({ app, request }) => app.connections.test(await readBody(request, connectionTestSchema)));
