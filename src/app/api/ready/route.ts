import { NextResponse } from 'next/server';
import { route } from '@/server/http/route-handler';
import type { Readiness } from '@/shared/contracts';

/** Probe de readiness (público): 200 com AMQP e Management API ok, 503 caso contrário. */
export const GET = route(async ({ app }) => {
  const amqp = app.bus.isConnected();
  const management = await app.admin.overview().then(
    () => true,
    () => false,
  );
  const body: Readiness = { ready: amqp && management, amqp, management };
  return NextResponse.json(body, { status: body.ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
});
