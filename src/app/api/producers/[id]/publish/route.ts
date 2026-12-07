import { readBody, route } from '@/server/http/route-handler';
import { burstSchema } from '@/shared/api/schemas';

export const POST = route<{ id: string }>(async ({ conn, params, request }) => {
  const { count } = await readBody(request, burstSchema);
  await conn.producers.publish(params.id, count);
});
