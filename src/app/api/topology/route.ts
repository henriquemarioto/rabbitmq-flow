import { parsePatternList } from '@/domain/shared/patterns';
import { readQuery, route } from '@/server/http/route-handler';
import { topologyQuerySchema } from '@/shared/api/schemas';

import type { Topology } from '@/shared/contracts';

export const GET = route(async ({ app, request, session }): Promise<Topology> => {
  const { system, filter, scope, clients } = readQuery(request, topologyQuerySchema);
  const topology = await app.topology.execute({
    includeSystem: system === '1',
    search: parsePatternList(filter),
    managedOnly: scope === 'managed',
    includeClients: clients === '1',
  });
  return { ...topology, session };
});
