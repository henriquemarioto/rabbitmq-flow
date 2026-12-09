import { appRoute } from '@/server/http/route-handler';

export const POST = appRoute(({ app }) => app.connections.deactivate());
