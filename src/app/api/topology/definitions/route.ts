import { NextResponse } from 'next/server';
import { route } from '@/server/http/route-handler';

/** Baixa o `definitions.json` do vhost (só recursos visíveis); só administradores. */
export const GET = route(
  async ({ conn }) => {
    const definitions = await conn.definitions.read();
    const safeVhost = conn.vhost.replace(/[^\w.-]+/g, '_') || 'default';
    const filename = `definitions-${safeVhost}-${new Date().toISOString().slice(0, 10)}.json`;
    return new NextResponse(JSON.stringify(definitions, null, 2), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` },
    });
  },
  { adminOnly: true },
);
