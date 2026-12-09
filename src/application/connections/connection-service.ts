import type { Session } from '@/domain/access';
import {
  effectiveAccess,
  ENV_CONNECTION_ID,
  redactCredentials,
  type ActiveConnectionInfo,
  type CheckResult,
  type ConnectionProfile,
  type ConnectionSecret,
  type ConnectionTestResult,
  type GlobalAccess,
  type ManagementCheckResult,
} from '@/domain/connections';
import { AppError, isAppError } from '@/domain/shared/errors';
import { msg, raw } from '@/i18n';
import type { ConnectionEndpoint, ConnectionsPage, ConnectionSummary } from '@/shared/contracts';
import type {
  AppState,
  AppStateRepository,
  ConnectionCreate,
  ConnectionPatch,
  ConnectionTest,
  Clock,
  ConnectionProbe,
  ConnectionResolver,
  ConnectionVault,
  IdGenerator,
  ProbeTarget,
  ResolvedConnection,
  StoredConnection,
} from '../ports';

/** Tempo máximo de cada teste (AMQP e Management correm em paralelo). */
export const PROBE_TIMEOUT_MS = 5000;

/** A parte do `ActiveConnectionManager` de que o serviço precisa. */
export interface ActiveConnections {
  current(): { id: string; vhost: string } | null;
  activate(id: string, vhost?: string): Promise<{ connection: ActiveConnectionInfo }>;
  deactivate(): Promise<void>;
  reloadIfActive(id: string): Promise<void>;
}

export interface ConnectionServiceDeps {
  vault: ConnectionVault;
  /** Conexão do `.env` (só leitura); `null` quando RABBITMQ_URL não está definida. */
  envConnection: { profile: ConnectionProfile; secret: ConnectionSecret } | null;
  globalAccess: GlobalAccess;
  appState: AppStateRepository;
  probe: ConnectionProbe;
  ids: IdGenerator;
  clock: Clock;
  /** ALLOW_CONNECTION_MANAGEMENT: `false` trava o app na conexão do `.env`. */
  allowManagement: boolean;
  active: ActiveConnections;
  /** Apaga o estado salvo (producers, layout…) de uma conexão removida. */
  deleteState(id: string): void;
}

type Known = { profile: ConnectionProfile; secret: ConnectionSecret };

/**
 * Casos de uso das conexões salvas (ADR-0011): listar, criar, editar, apagar, testar e ativar.
 * Senhas são só de escrita: nenhuma resposta as contém, e os textos de erro dos testes
 * passam por `redactCredentials` (e pela remoção literal da senha) antes de sair daqui.
 */
export class ConnectionService implements ConnectionResolver {
  constructor(private readonly deps: ConnectionServiceDeps) {}

  /** Tudo o que a tela inicial precisa numa chamada. */
  page(session: Session): ConnectionsPage {
    const status = this.deps.vault.status();
    const current = this.deps.active.current();
    return {
      connections: this.list(session),
      activeId: current?.id ?? null,
      activeVhost: current?.vhost ?? null,
      vault: { state: status.state, keySource: status.keySource },
      managementAllowed: this.deps.allowManagement,
      session,
    };
  }

  /**
   * A conexão do `.env` primeiro; depois as salvas, das usadas mais recentemente.
   * Só o administrador vê endereço, usuário e TLS: o leitor não ativa nem edita conexões,
   * e esses dados apontariam brokers (inclusive de produção) que ele nem pode abrir.
   */
  list(session: Session): ConnectionSummary[] {
    const state = this.deps.appState.get();
    const reveal = session.role === 'admin';
    const stored = this.deps.allowManagement ? this.deps.vault.list() : [];
    const env = this.deps.envConnection ? [this.summarize(this.deps.envConnection.profile, true, state, reveal)] : [];
    const saved = stored
      .map((c) => this.summarize(c, c.secret.password !== '', state, reveal))
      .sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name));
    return [...env, ...saved];
  }

  create(input: ConnectionCreate): ConnectionSummary {
    this.assertManagementAllowed();
    const { password, readOnly, allowUnmanagedWrites, protectedPatterns, tls, ...fields } = input;
    const connection: StoredConnection = {
      ...fields,
      id: this.newId(),
      source: 'vault',
      createdAt: this.deps.clock.now().toISOString(),
      tls: { caPem: tls.caPem, skipVerify: tls.skipVerify },
      // As proteções globais (READ_ONLY, PROTECTED_RESOURCES) não são copiadas: valem na ativação
      // (`effectiveAccess`), assim mudar o `.env` depois continua valendo para todas as conexões.
      settings: {
        readOnly: readOnly ?? input.environment === 'prod',
        allowUnmanagedWrites: allowUnmanagedWrites ?? this.deps.globalAccess.allowUnmanagedWrites,
        protectedPatterns: protectedPatterns ?? [],
      },
      secret: { password },
    };
    this.deps.vault.save(connection);
    return this.summarize(connection, true, this.deps.appState.get(), true);
  }

  async update(id: string, patch: ConnectionPatch): Promise<ConnectionSummary> {
    this.assertManagementAllowed();
    const current = this.stored(id);
    const { password, readOnly, allowUnmanagedWrites, protectedPatterns, tls, ...fields } = patch;
    const next: StoredConnection = {
      ...current,
      ...definedOnly(fields),
      tls: {
        caPem: tls?.caPem === undefined ? current.tls.caPem : tls.caPem,
        skipVerify: tls?.skipVerify ?? current.tls.skipVerify,
      },
      settings: {
        readOnly: readOnly ?? current.settings.readOnly,
        allowUnmanagedWrites: allowUnmanagedWrites ?? current.settings.allowUnmanagedWrites,
        protectedPatterns: protectedPatterns ?? current.settings.protectedPatterns,
      },
      secret: password === undefined ? current.secret : { password },
    };
    if (password === undefined) assertSameEndpoint(current, next);
    this.deps.vault.save(next);
    // Credenciais ou proteções novas valem já: a sessão ativa é recriada com elas.
    await this.deps.active.reloadIfActive(id);
    return this.summarize(next, true, this.deps.appState.get(), true);
  }

  async delete(id: string, confirm: string | null | undefined): Promise<void> {
    this.assertManagementAllowed();
    const current = this.stored(id);
    if (confirm !== current.name) throw AppError.precondition(msg('access.confirmRequired', { name: raw(current.name) }));
    if (this.deps.active.current()?.id === id) await this.deps.active.deactivate();
    this.deps.vault.delete(id);
    this.deps.appState.forget(id);
    this.deps.deleteState(id);
  }

  /** Testa AMQP e Management API em paralelo, sem salvar nada. */
  async test(input: ConnectionTest): Promise<ConnectionTestResult> {
    this.assertManagementAllowed();
    const target = this.probeTarget(input);
    const [amqp, management] = await Promise.all([
      this.deps.probe.testAmqp(target, PROBE_TIMEOUT_MS),
      this.deps.probe.testManagement(target, PROBE_TIMEOUT_MS),
    ]);
    return { amqp: scrub(amqp, target.password), management: scrub(management, target.password) };
  }

  /**
   * Vhosts visíveis para o usuário. Só com `id` (sem campos alterados) lista os da conexão salva,
   * o que também vale com o gerenciamento travado (troca de vhost no topo do canvas).
   */
  async vhosts(input: ConnectionTest): Promise<string[]> {
    const { id, ...fields } = input;
    const onlyId = id !== undefined && Object.values(fields).every((v) => v === undefined);
    if (!onlyId) this.assertManagementAllowed();
    const target = onlyId ? this.targetOf(this.known(id)) : this.probeTarget(input);
    return this.deps.probe.listVhosts(target, PROBE_TIMEOUT_MS);
  }

  /** Ativa a conexão (opcionalmente noutro vhost); a conexão AMQP abre em segundo plano. */
  async activate(id: string, vhost?: string): Promise<ActiveConnectionInfo> {
    try {
      const session = await this.deps.active.activate(id, vhost);
      return session.connection;
    } catch (error) {
      if (isAppError(error)) throw error;
      const reason = redactCredentials((error as Error)?.message ?? String(error));
      throw AppError.upstream(msg('connection.activateFailed', { reason: raw(reason) }), error);
    }
  }

  deactivate(): Promise<void> {
    return this.deps.active.deactivate();
  }

  /** `ConnectionResolver` do gerenciador de conexão ativa. */
  resolve(id: string, vhost?: string): ResolvedConnection {
    const { profile, secret } = this.known(id);
    return { profile, secret, vhost: vhost ?? profile.vhost, access: effectiveAccess(this.deps.globalAccess, profile.settings) };
  }

  // ------------------------------------------------------------------ internos

  private assertManagementAllowed(): void {
    if (!this.deps.allowManagement) throw AppError.forbidden(msg('connection.managementDisabled'));
  }

  /** Conexão do `.env` ou do cofre. Com o gerenciamento travado, só a do `.env` existe. */
  private known(id: string): Known {
    const env = this.deps.envConnection;
    if (id === ENV_CONNECTION_ID) {
      if (!env) throw AppError.notFound(msg('connection.notFound'));
      return env;
    }
    if (!this.deps.allowManagement) throw AppError.forbidden(msg('connection.managementDisabled'));
    const stored = this.findStored(id);
    return { profile: stripSecret(stored), secret: stored.secret };
  }

  /** Conexão editável do cofre (a do `.env` é definida pelo servidor). */
  private stored(id: string): StoredConnection {
    if (id === ENV_CONNECTION_ID) throw AppError.forbidden(msg('connection.envReadOnly'));
    return this.findStored(id);
  }

  private findStored(id: string): StoredConnection {
    if (this.deps.vault.status().state === 'locked') throw AppError.precondition(msg('vault.locked'));
    const found = this.deps.vault.find(id);
    if (!found) throw AppError.notFound(msg('connection.notFound'));
    return found;
  }

  /**
   * Alvo do teste: os campos do formulário, completados pela conexão salva quando há `id`.
   * A senha salva só segue para o mesmo endereço salvo: mudar host, porta, esquema ou Management URL
   * exige digitar a senha de novo (senão um admin poderia mandá-la para outro servidor).
   */
  private probeTarget(input: ConnectionTest): ProbeTarget {
    const { id, password, tls, ...fields } = input;
    const base = id === undefined ? null : this.known(id);
    const merged = {
      scheme: fields.scheme ?? base?.profile.scheme,
      host: fields.host ?? base?.profile.host,
      port: fields.port ?? base?.profile.port,
      vhost: fields.vhost ?? base?.profile.vhost ?? '/',
      username: fields.username ?? base?.profile.username,
      managementUrl: fields.managementUrl ?? base?.profile.managementUrl,
      tls: {
        caPem: tls?.caPem === undefined ? (base?.profile.tls.caPem ?? null) : tls.caPem,
        skipVerify: tls?.skipVerify ?? base?.profile.tls.skipVerify ?? false,
      },
    };
    if (password === undefined && base) assertSameEndpoint(base.profile, merged);
    const secret = password ?? base?.secret.password;
    const { scheme, host, port, username, managementUrl } = merged;
    if (!scheme || !host || !port || !username || !managementUrl || !secret) throw AppError.validation(msg('connection.testIncomplete'));
    return { ...merged, scheme, host, port, username, managementUrl, password: secret };
  }

  private targetOf({ profile, secret }: Known): ProbeTarget {
    const { scheme, host, port, vhost, username, managementUrl, tls } = profile;
    return { scheme, host, port, vhost, username: secret.managementUser ?? username, managementUrl, tls, password: secret.managementPassword ?? secret.password };
  }

  /** `reveal = false` omite o endpoint. create/update são escritas (o leitor é barrado antes), então revelam. */
  private summarize(
    profile: ConnectionProfile,
    hasPassword: boolean,
    state: Pick<AppState, 'lastUsed' | 'lastVhost'>,
    reveal: boolean,
  ): ConnectionSummary {
    const access = effectiveAccess(this.deps.globalAccess, profile.settings);
    const editable = profile.source === 'vault' && this.deps.allowManagement && this.deps.vault.status().state !== 'locked';
    // Lista explícita de campos: nada do perfil (nem segredos ou o PEM) passa sem querer.
    return {
      id: profile.id,
      name: profile.name,
      source: profile.source,
      editable,
      environment: profile.environment,
      endpoint: reveal ? endpointOf(profile) : null,
      vhost: profile.vhost,
      settings: { ...profile.settings, protectedPatterns: [...profile.settings.protectedPatterns] },
      effective: { readOnly: access.readOnly, readOnlySource: access.readOnly ? (access.readOnlySource ?? 'global') : null },
      hasPassword,
      lastUsedAt: state.lastUsed[profile.id] ?? null,
      // A do `.env` segue o vhost do `.env` (como no boot); as salvas reabrem no último vhost usado.
      lastVhost: profile.source === 'env' ? null : (state.lastVhost[profile.id] ?? null),
      active: this.deps.active.current()?.id === profile.id,
    };
  }

  private newId(): string {
    for (let attempt = 0; attempt < 10; attempt++) {
      const id = this.deps.ids.next();
      if (id !== ENV_CONNECTION_ID && !this.deps.vault.find(id)) return id;
    }
    throw new Error('Could not generate a unique connection id');
  }
}

const endpointOf = (profile: ConnectionProfile): ConnectionEndpoint => ({
  scheme: profile.scheme,
  host: profile.host,
  port: profile.port,
  username: profile.username,
  managementUrl: profile.managementUrl,
  tls: { hasCa: profile.tls.caPem !== null, skipVerify: profile.tls.skipVerify },
});

const definedOnly = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;

const stripSecret = ({ secret: _secret, ...profile }: StoredConnection): ConnectionProfile => profile;

type Endpoint = Pick<ConnectionProfile, 'scheme' | 'host' | 'port' | 'managementUrl' | 'tls'>;
type PartialEndpoint = { [K in Exclude<keyof Endpoint, 'tls'>]?: Endpoint[K] | undefined } & { tls: Endpoint['tls'] };

/**
 * A senha salva só pode ir para o endereço onde foi salva, e só com uma verificação de TLS
 * tão forte quanto a salva: ligar "ignorar verificação" ou trocar a CA deixaria outro servidor
 * se passar pelo broker e receber a senha. Remover a CA volta às CAs do sistema (mais estrito) e é livre.
 */
function assertSameEndpoint(saved: Endpoint, next: PartialEndpoint): void {
  const changed = (['scheme', 'host', 'port', 'managementUrl'] as const).some((key) => next[key] !== undefined && next[key] !== saved[key]);
  const weakerTls = (next.tls.skipVerify && !saved.tls.skipVerify) || (next.tls.caPem !== null && next.tls.caPem !== saved.tls.caPem);
  if (changed || weakerTls) throw AppError.validation(msg('connection.passwordRequired'));
}

/** Detalhe técnico sem credenciais: URLs redigidas e a senha removida mesmo fora de uma URL. */
function scrub<T extends CheckResult | ManagementCheckResult>(result: T, password: string): T {
  if (result.detail === null) return result;
  let detail = redactCredentials(result.detail);
  if (password.length >= 3) detail = detail.split(password).join('***');
  return { ...result, detail };
}
