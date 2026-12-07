import { route } from '@/server/http/route-handler';

// Só leituras da Management API; restrito a administradores (expõe dados dos nós do cluster).
export const GET = route(({ conn }) => conn.health.report(), { adminOnly: true });
