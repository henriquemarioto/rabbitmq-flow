import { route } from '@/server/http/route-handler';

// Só leitura do histórico em memória (nada vai ao broker): leitores podem ver e não há auditoria.
export const GET = route<{ name: string }>(({ conn, params }) => conn.history.view(params.name));
