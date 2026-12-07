import { route } from '@/server/http/route-handler';

export const POST = route(({ conn }) => conn.scenarios.reset());
