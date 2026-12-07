import { route } from '@/server/http/route-handler';

/** Para o consumo e desconecta o consumer da fila. */
export const POST = route<{ id: string }>(({ conn, params }) => conn.consumers.detach(params.id));
