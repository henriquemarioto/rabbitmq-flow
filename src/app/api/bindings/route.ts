import { readBody, route } from '@/server/http/route-handler';
import { bindingRefSchema, bindingSpecSchema } from '@/shared/api/schemas';

export const POST = route(async ({ app, request }) => app.bindings.create(await readBody(request, bindingSpecSchema)));

export const DELETE = route(async ({ app, request }) => app.bindings.delete(await readBody(request, bindingRefSchema)));
