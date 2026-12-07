import { readBody, route } from '@/server/http/route-handler';
import { snapshotSchema } from '@/shared/api/schemas';

/** Cria os recursos de um arquivo exportado. Qualquer conflito aborta antes de criar algo (409). */
export const POST = route(async ({ conn, request }) => conn.transfer.import(await readBody(request, snapshotSchema)));
