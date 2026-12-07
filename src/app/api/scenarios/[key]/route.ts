import { route } from '@/server/http/route-handler';

export const POST = route<{ key: string }>(({ conn, params }) => conn.scenarios.load(params.key));
