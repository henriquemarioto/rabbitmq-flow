import { readQuery, route } from '@/server/http/route-handler';
import { routingQuerySchema } from '@/shared/api/schemas';

// Simulação pura (só leituras da Management API): leitores podem usar e não há auditoria.
export const GET = route(({ conn, request }) => conn.routing.test(readQuery(request, routingQuerySchema)));
