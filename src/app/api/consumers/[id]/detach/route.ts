import { route } from '@/server/http/route-handler';

/** Para o consumo e desconecta o consumer da fila. */
export const POST = route<{ id: string }>(({ app, params }) => app.consumers.detach(params.id));
