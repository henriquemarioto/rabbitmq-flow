import { appRoute, readBody } from '@/server/http/route-handler';
import { connectionTestSchema } from '@/shared/api/schemas';
import type { VhostList } from '@/shared/contracts';

export const POST = appRoute(async ({ app, request }): Promise<VhostList> => ({
  vhosts: await app.connections.vhosts(await readBody(request, connectionTestSchema)),
}));
