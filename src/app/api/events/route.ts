import { readQuery, route } from '@/server/http/route-handler';
import { eventsQuerySchema } from '@/shared/api/schemas';
import type { EventsPage } from '@/shared/contracts';

export const GET = route(({ app, request }): EventsPage => {
  const { after } = readQuery(request, eventsQuerySchema);
  return { events: app.events.after(after), last: app.events.lastId() };
});

export const DELETE = route(
  ({ app }) => {
    app.events.clear();
  },
  { allowInReadOnly: true },
);
