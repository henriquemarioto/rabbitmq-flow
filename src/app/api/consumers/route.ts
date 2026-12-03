import { readBody, route } from '@/server/http/route-handler';
import { consumerCreateSchema } from '@/shared/api/schemas';

export const POST = route(async ({ app, request }) => app.consumers.create(await readBody(request, consumerCreateSchema)));
