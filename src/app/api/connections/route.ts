import { appRoute, readBody } from '@/server/http/route-handler';
import { connectionCreateSchema } from '@/shared/api/schemas';

/** Tela inicial: conexões (sem segredos), a ativa e o estado do cofre. */
export const GET = appRoute(({ app, session }) => app.connections.page(session));

/** Salva uma conexão nova no cofre (admin; a senha nunca volta na resposta). */
export const POST = appRoute(async ({ app, request }) => app.connections.create(await readBody(request, connectionCreateSchema)));
