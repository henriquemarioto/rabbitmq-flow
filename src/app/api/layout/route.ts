import { readBody, route } from '@/server/http/route-handler';
import { layoutSchema } from '@/shared/api/schemas';

/** Posições dos nós no canvas: não alteram o broker, então são permitidas em modo somente leitura. */
export const PUT = route(
  async ({ conn, request }) => {
    conn.layout.save(await readBody(request, layoutSchema));
  },
  { allowInReadOnly: true },
);
