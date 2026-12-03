import { readBody, route } from '@/server/http/route-handler';
import { createQueueSchema } from '@/shared/api/schemas';

export const POST = route(async ({ app, request }) => {
  const { spec, withDeadLetterQueue } = await readBody(request, createQueueSchema);
  await app.queues.create(spec, { withDeadLetterQueue });
});
