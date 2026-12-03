import { readQuery, route } from '@/server/http/route-handler';
import { topologyQuerySchema } from '@/shared/api/schemas';

export const GET = route(({ app, request }) => {
  const { system } = readQuery(request, topologyQuerySchema);
  return app.topology.execute({ includeSystem: system === '1' });
});
