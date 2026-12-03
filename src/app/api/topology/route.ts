import { parsePatternList } from '@/domain/shared/patterns';
import { readQuery, route } from '@/server/http/route-handler';
import { topologyQuerySchema } from '@/shared/api/schemas';

export const GET = route(({ app, request }) => {
  const { system, filter, scope } = readQuery(request, topologyQuerySchema);
  return app.topology.execute({ includeSystem: system === '1', search: parsePatternList(filter), managedOnly: scope === 'managed' });
});
