import { route } from '@/server/http/route-handler';

export const POST = route(({ app }) => app.scenarios.reset());
