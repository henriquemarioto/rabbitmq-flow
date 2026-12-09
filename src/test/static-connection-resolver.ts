import { effectiveAccess, type ConnectionProfile, type ConnectionSecret, type GlobalAccess } from '@/domain/connections';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import type { ConnectionResolver, ResolvedConnection } from '@/application/ports';

export interface KnownConnection {
  profile: ConnectionProfile;
  secret: ConnectionSecret;
}

/**
 * Resolve conexões de uma lista fixa (apoio de testes; em produção quem resolve é o `ConnectionService`).
 * As proteções efetivas somam as globais às da conexão (`effectiveAccess`).
 */
export class StaticConnectionResolver implements ConnectionResolver {
  constructor(
    private readonly connections: readonly KnownConnection[],
    private readonly global: GlobalAccess,
  ) {}

  resolve(id: string, vhost?: string): ResolvedConnection {
    const found = this.connections.find((c) => c.profile.id === id);
    if (!found) throw AppError.notFound(msg('connection.notFound'));
    return {
      profile: found.profile,
      secret: found.secret,
      vhost: vhost ?? found.profile.vhost,
      access: effectiveAccess(this.global, found.profile.settings),
    };
  }
}
