import { readBody, route } from '@/server/http/route-handler';
import { deadLetterSchema } from '@/shared/api/schemas';

export const PUT = route<{ name: string }>(async ({ app, params, request }) =>
  app.queues.setDeadLetter(params.name, await readBody(request, deadLetterSchema)),
);

export const DELETE = route<{ name: string }>(({ app, params }) => app.queues.removeDeadLetter(params.name));
