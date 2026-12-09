import { readBody, route } from '@/server/http/route-handler';
import { producerCreateSchema } from '@/shared/api/schemas';

export const POST = route(async ({ conn, request }) => conn.producers.create(await readBody(request, producerCreateSchema)));
