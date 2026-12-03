import { readBody, route } from '@/server/http/route-handler';
import { publishToExchangeSchema } from '@/shared/api/schemas';

export const POST = route<{ name: string }>(async ({ app, params, request }) => {
  const { count, ...message } = await readBody(request, publishToExchangeSchema);
  await app.publisher.publishMany({ ...message, exchange: params.name }, 'manual', count);
});
