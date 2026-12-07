import { readBody, route } from '@/server/http/route-handler';
import { publishToExchangeSchema } from '@/shared/api/schemas';

export const POST = route<{ name: string }>(async ({ conn, params, request }) => {
  const { count, ...message } = await readBody(request, publishToExchangeSchema);
  await conn.publisher.publishMany({ ...message, exchange: params.name }, 'manual', count);
});
