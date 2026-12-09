import { readQuery, route } from '@/server/http/route-handler';
import { diffQuerySchema } from '@/shared/api/schemas';

// Lê outra conexão salva com as credenciais dela: só administradores, e o uso (com a conexão lida) fica na auditoria.
export const GET = route(
  ({ app, conn, request, auditTarget }) => {
    const query = readQuery(request, diffQuerySchema);
    auditTarget({ connection: query.with, ...(query.vhost ? { vhost: query.vhost } : {}) });
    return app.diff.compare(conn, query);
  },
  { adminOnly: true, audit: true },
);
