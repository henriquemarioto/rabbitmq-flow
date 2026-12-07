import { readBody, route } from '@/server/http/route-handler';
import { bindingRefSchema, bindingSpecSchema } from '@/shared/api/schemas';

export const POST = route(async ({ conn, request }) => conn.bindings.create(await readBody(request, bindingSpecSchema)));

export const DELETE = route(async ({ conn, request }) => conn.bindings.delete(await readBody(request, bindingRefSchema)));
