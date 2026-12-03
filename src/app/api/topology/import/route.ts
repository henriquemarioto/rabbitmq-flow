import { readBody, route } from '@/server/http/route-handler';
import { snapshotSchema } from '@/shared/api/schemas';

/** Cria os recursos de um arquivo exportado. Qualquer conflito aborta antes de criar algo (409). */
export const POST = route(async ({ app, request }) => app.transfer.import(await readBody(request, snapshotSchema)));
