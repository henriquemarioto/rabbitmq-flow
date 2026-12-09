import { ENV_CONNECTION_ID, redactCredentials } from '@/domain/connections';
import { isConnectionClosed } from '@/domain/shared/errors';
import type { AppStateRepository, Clock, ConnectionResolver, SessionFactory } from '../ports';
import type { ConnectionSession } from './connection-session';

export interface ActiveConnectionManagerDeps {
  factory: SessionFactory;
  resolver: ConnectionResolver;
  appState: AppStateRepository;
  clock: Clock;
  /** Conexão ativada no primeiro boot (a do `.env`, se existir). */
  fallbackId: string | null;
  /** Saída de erros (padrão: `console.error`); o texto já chega sem credenciais. */
  logError?: (message: string) => void;
}

/**
 * Mantém a única conexão ativa do processo (ADR-0012).
 * Operações são serializadas: a sessão anterior é descartada antes de a próxima ser criada,
 * então nunca há duas conexões AMQP nem dois donos do mesmo arquivo de estado.
 */
export class ActiveConnectionManager {
  private session: ConnectionSession | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: ActiveConnectionManagerDeps) {}

  current(): ConnectionSession | null {
    return this.session;
  }

  /**
   * Ativa a conexão (opcionalmente noutro vhost). A conexão AMQP abre em segundo plano,
   * com retentativas, como no boot: a ativação não espera o broker responder.
   */
  activate(id: string, vhost?: string): Promise<ConnectionSession> {
    return this.exclusive(() => this.switchTo(id, vhost));
  }

  /** Fecha a conexão ativa e lembra que não há nenhuma (o próximo boot não reativa). */
  deactivate(): Promise<void> {
    return this.exclusive(async () => {
      await this.disposeCurrent();
      this.deps.appState.setActive(null);
    });
  }

  /**
   * Boot: reativa a última conexão ativa ou, no primeiro boot, a do `.env`.
   * Falhas são registradas e deixam o app sem conexão (a interface mostra a tela de conexões).
   */
  restore(): Promise<void> {
    return this.exclusive(async () => {
      const target = this.restoreTarget();
      if (!target) return;
      try {
        await this.switchTo(target.id, target.vhost);
      } catch (error) {
        this.logError(`Could not restore connection "${target.id}": ${describeError(error)}`);
      }
    });
  }

  /** Recria a sessão se a conexão alterada for a ativa (novas credenciais ou proteções). */
  reloadIfActive(id: string): Promise<void> {
    return this.exclusive(async () => {
      if (this.session?.id !== id) return;
      await this.switchTo(id, this.session.vhost);
    });
  }

  /** Desligamento do processo: descarta a sessão mas mantém a conexão ativa para o próximo boot. */
  dispose(): Promise<void> {
    return this.exclusive(() => this.disposeCurrent());
  }

  flush(): void {
    this.session?.flush();
  }

  private async switchTo(id: string, vhost: string | undefined): Promise<ConnectionSession> {
    // Resolve antes de descartar: id desconhecido ou vault ilegível não derruba a conexão que funciona.
    const target = this.deps.resolver.resolve(id, vhost);
    await this.disposeCurrent();
    const session = this.deps.factory.create(target);
    this.session = session;
    session.start().catch((error: unknown) => {
      // Fechada de propósito (troca de conexão ou desligamento) antes de conectar: não é falha.
      if (isConnectionClosed(error)) return;
      this.logError(`Connection "${id}" failed to start: ${describeError(error)}`);
    });
    this.deps.appState.setActive({ id, vhost: target.vhost });
    this.deps.appState.touch(id, this.deps.clock.now().toISOString());
    return session;
  }

  private restoreTarget(): { id: string; vhost: string | undefined } | null {
    const { active } = this.deps.appState.get();
    if (active) {
      // A conexão do `.env` segue o vhost configurado nele (editar o `.env` e reiniciar precisa valer).
      return { id: active.id, vhost: active.id === ENV_CONNECTION_ID ? undefined : active.vhost };
    }
    if (!this.deps.appState.exists() && this.deps.fallbackId) return { id: this.deps.fallbackId, vhost: undefined };
    return null;
  }

  private async disposeCurrent(): Promise<void> {
    const session = this.session;
    // Sai de `current()` antes de descartar: requisições novas não pegam uma sessão fechando.
    this.session = null;
    if (!session) return;
    await session.dispose().catch((error: unknown) => this.logError(`Failed to close connection "${session.id}": ${describeError(error)}`));
  }

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private logError(message: string): void {
    (this.deps.logError ?? console.error)(message);
  }
}

const describeError = (error: unknown): string => redactCredentials((error as Error)?.message ?? String(error));
