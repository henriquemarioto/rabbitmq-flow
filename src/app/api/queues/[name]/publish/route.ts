import { DEFAULT_EXCHANGE_NAME } from '@/domain/broker';
import { readBody, route } from '@/server/http/route-handler';
import { publishToQueueSchema } from '@/shared/api/schemas';

/** Publica pela default exchange: routing key = nome da fila. */
export const POST = route<{ name: string }>(async ({ conn, params, request }) => {
  const { count, ...message } = await readBody(request, publishToQueueSchema);
  await conn.publisher.publishMany({ ...message, exchange: DEFAULT_EXCHANGE_NAME, routingKey: params.name }, 'manual', count);
});
