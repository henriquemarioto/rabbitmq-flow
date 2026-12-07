import type { AccessSettings } from '@/domain/access';
import type { ConnectionProfile, ConnectionSecret } from '@/domain/connections';
import type { ConnectionSession } from '../connections/connection-session';

/** Conexão pronta para ser ativada: perfil, segredos, vhost escolhido e proteções efetivas. */
export interface ResolvedConnection {
  profile: ConnectionProfile;
  secret: ConnectionSecret;
  vhost: string;
  access: AccessSettings;
}

/** Monta uma sessão (adaptadores e casos de uso) para uma conexão. Não abre a conexão AMQP. */
export interface SessionFactory {
  create(target: ResolvedConnection): ConnectionSession;
}

/** Encontra uma conexão pelo id. Falha com `notFound` se ela não existir. */
export interface ConnectionResolver {
  /** Sem `vhost`, usa o vhost configurado na conexão. */
  resolve(id: string, vhost?: string): ResolvedConnection;
}

export interface ActiveTarget {
  id: string;
  vhost: string;
}

/** Estado global do app (sem segredos): conexão ativa e uso recente de cada conexão. */
export interface AppState {
  version: 1;
  active: ActiveTarget | null;
  /** Id da conexão → último uso (ISO 8601). */
  lastUsed: Record<string, string>;
  /** Id da conexão → último vhost aberto. */
  lastVhost: Record<string, string>;
}

export interface AppStateRepository {
  /** O estado já foi gravado alguma vez (distingue o primeiro boot de "nenhuma conexão ativa"). */
  exists(): boolean;
  get(): AppState;
  setActive(target: ActiveTarget | null): void;
  touch(id: string, isoDate: string): void;
  /** Esquece uma conexão apagada. */
  forget(id: string): void;
}
