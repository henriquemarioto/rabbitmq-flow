import type { AccessSettings } from '@/domain/access';
import type { Definitions } from '@/domain/broker';
import type { CheckResult, ConnectionEndpoint, ConnectionProfile, ConnectionSecret, ManagementCheckResult } from '@/domain/connections';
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

/** Lê as definições (topologia) de um vhost, só com leituras da Management API. */
export interface DefinitionsReader {
  read(): Promise<Definitions>;
}

/** Monta um leitor de definições para outra conexão salva (sem AMQP, só Management API). */
export interface DefinitionsReaderFactory {
  create(target: ResolvedConnection): DefinitionsReader;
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

/** Conexão salva, com os segredos (só existe no servidor; nunca vai para respostas nem logs). */
export type StoredConnection = ConnectionProfile & { secret: ConnectionSecret };

export type VaultState = 'ok' | 'empty' | 'locked';
/** `file` = chave gerada em `DATA_DIR/connections.key` (o app avisa: em servidores, use a variável). */
export type VaultKeySource = 'env' | 'file';
/** Por que o cofre está trancado (`unreadable` = arquivo ilegível ou JSON inválido). */
export type VaultLockReason = 'format' | 'keyMismatch' | 'tampered' | 'unreadable';

export interface VaultStatus {
  state: VaultState;
  keySource: VaultKeySource;
  reason?: VaultLockReason;
}

/** Cofre das conexões salvas (ADR-0011). Trancado, recusa escritas com `vault.locked`. */
export interface ConnectionVault {
  status(): VaultStatus;
  list(): StoredConnection[];
  find(id: string): StoredConnection | undefined;
  save(connection: StoredConnection): void;
  delete(id: string): void;
}

/** Endereço e credenciais a testar (ainda não salvos, ou mesclados com os segredos salvos). */
export interface ProbeTarget extends ConnectionEndpoint {
  password: string;
}

/** Testa conexões sem ativá-las (formulário de conexão). */
export interface ConnectionProbe {
  /** Abre e fecha uma conexão AMQP. Nunca rejeita: falhas viram `ok: false`. */
  testAmqp(target: ProbeTarget, timeoutMs: number): Promise<CheckResult>;
  /** Credenciais, versão, tags do usuário e acesso ao vhost na Management API. Nunca rejeita. */
  testManagement(target: ProbeTarget, timeoutMs: number): Promise<ManagementCheckResult>;
  /** Nomes dos vhosts visíveis para o usuário. Falha com `AppError.upstream`. */
  listVhosts(target: ProbeTarget, timeoutMs: number): Promise<string[]>;
}
