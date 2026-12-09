import { route } from '@/server/http/route-handler';

export const POST = route<{ id: string }>(({ conn, params }) => conn.producers.stop(params.id));
