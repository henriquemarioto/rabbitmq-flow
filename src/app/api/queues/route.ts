import { readBody, route } from '@/server/http/route-handler';
import { createQueueSchema } from '@/shared/api/schemas';

export const POST = route(async ({ conn, request }) => {
  const { spec, withDeadLetterQueue } = await readBody(request, createQueueSchema);
  await conn.queues.create(spec, { withDeadLetterQueue });
});
