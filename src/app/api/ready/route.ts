import { NextResponse } from 'next/server';
import { appRoute } from '@/server/http/route-handler';
import type { Readiness } from '@/shared/contracts';

/**
 * Probe de readiness (público). Com conexão ativa: 200 com AMQP e Management API ok, 503 caso contrário.
 * Sem conexão ativa, o processo está pronto para escolher uma (200).
 */
export const GET = appRoute(async ({ conn }) => {
  if (!conn) return ready({ ready: true, amqp: false, management: false, connection: false });
  const amqp = conn.bus.isConnected();
  const management = await conn.admin.overview().then(
    () => true,
    () => false,
  );
  return ready({ ready: amqp && management, amqp, management, connection: true });
});

const ready = (body: Readiness) => NextResponse.json(body, { status: body.ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
