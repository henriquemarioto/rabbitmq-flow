import { readQuery, route } from '@/server/http/route-handler';
import { diffQuerySchema } from '@/shared/api/schemas';

// Lê outra conexão salva com as credenciais dela: só administradores, e o uso fica na auditoria.
export const GET = route(({ app, conn, request }) => app.diff.compare(conn, readQuery(request, diffQuerySchema)), { adminOnly: true, audit: true });
