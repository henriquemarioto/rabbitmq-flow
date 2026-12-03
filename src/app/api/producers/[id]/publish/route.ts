import { readBody, route } from '@/server/http/route-handler';
import { burstSchema } from '@/shared/api/schemas';

export const POST = route<{ id: string }>(async ({ app, params, request }) => {
  const { count } = await readBody(request, burstSchema);
  await app.producers.publish(params.id, count);
});
