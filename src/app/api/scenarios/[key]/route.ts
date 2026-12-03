import { route } from '@/server/http/route-handler';

export const POST = route<{ key: string }>(({ app, params }) => app.scenarios.load(params.key));
