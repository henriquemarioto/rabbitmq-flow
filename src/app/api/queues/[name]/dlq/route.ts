import { route } from '@/server/http/route-handler';

export const POST = route<{ name: string }>(({ app, params }) => app.queues.createDeadLetterQueue(params.name));
