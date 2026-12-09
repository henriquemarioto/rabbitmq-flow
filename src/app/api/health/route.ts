import { appRoute } from '@/server/http/route-handler';
import type { Health } from '@/shared/contracts';

/** Liveness (público): sem nomes nem endereços de conexões. */
export const GET = appRoute(
  ({ app, conn }): Health => ({
    ok: true,
    amqp: conn?.bus.isConnected() ?? false,
    connected: conn !== null,
    warnings: app.vaultKeySource === 'file' ? ['vaultKeyGenerated'] : [],
  }),
);
