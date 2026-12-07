import 'server-only';
import type { ResolvedConnection } from '@/application/ports';
import { CounterRateTracker } from '@/infrastructure/rabbitmq/counter-rate-tracker';
import { createHttpTransport } from '@/infrastructure/rabbitmq/http-transport';
import { ManagementBrokerAdmin } from '@/infrastructure/rabbitmq/management-broker-admin';
import { ManagementClient } from '@/infrastructure/rabbitmq/management-client';

export interface ManagementAdminOptions {
  timeoutMs: number;
  cacheMs: number;
}

/**
 * Adaptador da Management API para uma conexão e vhost. Usado pela sessão ativa e pelo diff
 * de ambientes (que lê outra conexão salva sem ativá-la).
 */
export function createManagementAdmin(target: ResolvedConnection, options: ManagementAdminOptions): ManagementBrokerAdmin {
  const { profile, secret, vhost } = target;
  // TLS personalizado (CA própria ou sem verificação) exige o transporte sobre node:https.
  const customTls = profile.tls.caPem !== null || profile.tls.skipVerify;
  const management = new ManagementClient({
    url: profile.managementUrl,
    user: secret.managementUser ?? profile.username,
    password: secret.managementPassword ?? secret.password,
    vhost,
    timeoutMs: options.timeoutMs,
    ...(customTls ? { transport: createHttpTransport(profile.tls) } : {}),
  });
  return new ManagementBrokerAdmin(management, new CounterRateTracker(), { cacheMs: options.cacheMs });
}
