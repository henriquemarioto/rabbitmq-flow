import { route } from '@/server/http/route-handler';

export const POST = route<{ name: string }>(({ conn, params }) => conn.queues.createDeadLetterQueue(params.name));
