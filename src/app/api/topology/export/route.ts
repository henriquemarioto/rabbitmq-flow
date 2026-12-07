import { NextResponse } from 'next/server';
import { parsePatternList } from '@/domain/shared/patterns';
import { readQuery, route } from '@/server/http/route-handler';
import { exportQuerySchema } from '@/shared/api/schemas';

/** Baixa a topologia visível (respeita a busca e o escopo, ignora o limite do canvas) como JSON versionado. */
export const GET = route(async ({ conn, request }) => {
  const { filter, scope } = readQuery(request, exportQuerySchema);
  const snapshot = await conn.transfer.export({ search: parsePatternList(filter), managedOnly: scope === 'managed' });
  const safeVhost = snapshot.vhost.replace(/[^\w.-]+/g, '_') || 'default';
  const filename = `rabbitmq-flow-${safeVhost}-${snapshot.exportedAt.slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(snapshot, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` },
  });
});
