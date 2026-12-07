import { diffDefinitions } from '@/domain/broker';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import type { TopologyDiffView } from '@/shared/contracts';
import type { ConnectionResolver, DefinitionsReader, DefinitionsReaderFactory } from '../ports';

export interface TopologyDiffDeps {
  resolver: ConnectionResolver;
  readers: DefinitionsReaderFactory;
}

/** O lado esquerdo do diff: a sessão da conexão ativa. */
export interface DiffSide {
  id: string;
  vhost: string;
  connection: { name: string };
  definitions: DefinitionsReader;
}

/**
 * Compara a topologia da conexão ativa com a de outra conexão salva (ex.: staging × produção).
 * A outra conexão é lida só pela Management API, com as credenciais salvas dela, sem abrir AMQP
 * e sem ativá-la. Quem chama (a rota) restringe o uso a administradores.
 */
export class TopologyDiffService {
  constructor(private readonly deps: TopologyDiffDeps) {}

  async compare(active: DiffSide, query: { with: string; vhost?: string | undefined }): Promise<TopologyDiffView> {
    const target = this.deps.resolver.resolve(query.with, query.vhost);
    if (target.profile.id === active.id && target.vhost === active.vhost) throw AppError.validation(msg('diff.sameConnection'));
    const reader = this.deps.readers.create(target);
    const [left, right] = await Promise.all([active.definitions.read(), reader.read()]);
    return {
      left: { id: active.id, name: active.connection.name, vhost: active.vhost },
      right: { id: target.profile.id, name: target.profile.name, vhost: target.vhost },
      diff: diffDefinitions(left, right),
    };
  }
}
