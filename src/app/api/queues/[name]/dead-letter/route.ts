import { readBody, route } from '@/server/http/route-handler';
import { deadLetterSchema } from '@/shared/api/schemas';

export const PUT = route<{ name: string }>(async ({ conn, params, request }) =>
  conn.queues.setDeadLetter(params.name, await readBody(request, deadLetterSchema)),
);

export const DELETE = route<{ name: string }>(({ conn, params }) => conn.queues.removeDeadLetter(params.name));
