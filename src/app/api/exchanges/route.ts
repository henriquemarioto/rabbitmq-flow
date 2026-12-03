import { readBody, route } from '@/server/http/route-handler';
import { exchangeSpecSchema } from '@/shared/api/schemas';

export const POST = route(async ({ app, request }) => app.exchanges.create(await readBody(request, exchangeSpecSchema)));
