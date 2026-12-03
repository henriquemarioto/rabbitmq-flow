import { route } from '@/server/http/route-handler';
import type { Health } from '@/shared/contracts';

export const GET = route(({ app }): Health => ({ ok: true, amqp: app.bus.isConnected() }));
