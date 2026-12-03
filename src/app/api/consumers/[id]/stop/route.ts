import { route } from '@/server/http/route-handler';

export const POST = route<{ id: string }>(({ app, params }) => app.consumers.stop(params.id));
