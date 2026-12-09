import type { Role } from '@/domain/access';

export type AuditOutcome = 'ok' | 'denied' | 'error';

/**
 * Registro de uma ação que altera (ou pode alterar) o broker ou o estado do app.
 * Nunca inclui corpo de requisição nem payloads: só quem, o quê e o resultado.
 */
export interface AuditEntry {
  ts: string;
  user: string;
  role: Role;
  method: string;
  /** Caminho da API, com o nome do recurso (ex.: `/api/queues/orders/purge`). */
  path: string;
  outcome: AuditOutcome;
  status: number;
  /** Id da conexão ativa no momento da ação (em qual broker aconteceu). */
  connection?: string;
  /** Vhost da conexão ativa. */
  vhost?: string;
  /** Outra conexão envolvida, quando não é a ativa (ex.: o lado direito do diff de ambientes). */
  target?: AuditTarget;
}

/** Conexão (e vhost, se escolhido) acessada além da ativa. */
export interface AuditTarget {
  connection: string;
  vhost?: string;
}

export interface AuditLog {
  record(entry: AuditEntry): void;
}
