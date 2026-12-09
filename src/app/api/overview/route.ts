import { route } from '@/server/http/route-handler';

export const GET = route(({ conn }) => conn.admin.overview());
