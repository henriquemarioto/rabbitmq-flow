import { appRoute, readQuery } from '@/server/http/route-handler';
import { eventsQuerySchema } from '@/shared/api/schemas';
import type { EventsPage } from '@/shared/contracts';

/** O log de eventos é da sessão: sem conexão ativa, vazio. */
export const GET = appRoute(({ conn, request }): EventsPage => {
  const { after } = readQuery(request, eventsQuerySchema);
  return conn ? { events: conn.events.after(after), last: conn.events.lastId() } : { events: [], last: 0 };
});

export const DELETE = appRoute(({ conn }) => {
  conn?.events.clear();
});
