import { readBody, route } from '@/server/http/route-handler';
import { consumerCreateSchema } from '@/shared/api/schemas';

export const POST = route(async ({ conn, request }) => conn.consumers.create(await readBody(request, consumerCreateSchema)));
