import { route } from '@/server/http/route-handler';

export const GET = route(({ app }) => app.admin.overview());
