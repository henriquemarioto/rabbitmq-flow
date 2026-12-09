/**
 * Classificação das falhas ao testar ou abrir uma conexão, para mostrar ao usuário
 * uma causa provável (e não só o texto cru do amqplib ou da Management API).
 */
export const CONNECTION_FAILURES = ['authFailed', 'vhostNotFound', 'missingMonitoringTag', 'tlsError', 'unreachable', 'timeout', 'unknown'] as const;
export type ConnectionFailure = (typeof CONNECTION_FAILURES)[number];

export interface CheckResult {
  ok: boolean;
  failure: ConnectionFailure | null;
  /** Texto técnico já sem credenciais (ver `redactCredentials`). */
  detail: string | null;
  latencyMs: number;
}

export interface ManagementCheckResult extends CheckResult {
  version: string | null;
  tags: string[];
  /** O usuário não tem a tag `monitoring` (nem `administrator`): dados de nós e aplicações ficam limitados. */
  missingMonitoring: boolean;
}

export interface ConnectionTestResult {
  amqp: CheckResult;
  management: ManagementCheckResult;
}

const NETWORK_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ECONNRESET', 'ENETUNREACH', 'EAI_AGAIN']);

/** Erro do amqplib/Node → categoria. A ordem importa: rede antes de TLS, autenticação antes de vhost. */
export function classifyAmqpError(error: { code?: string | number; message: string }): ConnectionFailure {
  const code = error.code === undefined ? '' : String(error.code);
  const message = error.message ?? '';
  if (NETWORK_CODES.has(code)) return 'unreachable';
  if (code === 'ETIMEDOUT' || /timeout|timed out/i.test(message)) return 'timeout';
  if (code === '403' || /ACCESS[-_]REFUSED|\b403\b/i.test(message)) return 'authFailed';
  // O amqplib às vezes só diz que o broker fechou no `connection.open`, o passo que escolhe o vhost.
  if (code === '530' || /NOT[-_]ALLOWED|\b530\b|vhost|Expected ConnectionOpenOk/i.test(message)) return 'vhostNotFound';
  if (/CERT_|SSL|ERR_TLS|self[- ]signed|UNABLE_TO_VERIFY/i.test(`${code} ${message}`)) return 'tlsError';
  return 'unknown';
}

/** Status HTTP da Management API → categoria (`null` quando deu certo). */
export function classifyManagementStatus(status: number, reason: string): ConnectionFailure | null {
  if (status >= 200 && status < 300) return null;
  if (status === 401 || status === 403) return 'authFailed';
  if (status === 404) return 'vhostNotFound';
  if (status === 408 || status === 504 || /timeout/i.test(reason)) return 'timeout';
  if (status === 502 || status === 503) return 'unreachable';
  return 'unknown';
}
