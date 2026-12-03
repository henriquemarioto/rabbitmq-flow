import { createHash, timingSafeEqual } from 'node:crypto';
import { ANONYMOUS, isRole, type Session } from '@/domain/access';
import { msg, type Message } from '@/i18n';

/** Header exigido em requisições que alteram estado: navegadores não o enviam em requisições cross-site sem CORS (proteção CSRF). */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'rabbitmq-flow';

/** Headers com a sessão autenticada, definidos SOMENTE pelo proxy (valores vindos do cliente são descartados). */
export const SESSION_USER_HEADER = 'x-flow-user';
export const SESSION_ROLE_HEADER = 'x-flow-role';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Rotas sem autenticação (probes de orquestradores). */
const PUBLIC_PATHS = new Set(['/api/health', '/api/ready']);

export interface Credentials {
  username: string;
  password: string;
}

/** Credenciais por perfil. `null` = dashboard sem autenticação (todos são admin). */
export type AuthConfig = { admin: Credentials; viewer: Credentials | null } | null;

export type GuardResult = { ok: true; session: Session | null } | { ok: false; status: 401 | 403; error: Message };

const digest = (value: string) => createHash('sha256').update(value).digest();
/** Comparação em tempo constante (o hash iguala os tamanhos). */
const safeEqual = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export function parseBasicAuth(header: string | null): Credentials | null {
  if (!header?.toLowerCase().startsWith('basic ')) return null;
  const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  if (separator === -1) return null;
  return { username: decoded.slice(0, separator), password: decoded.slice(separator + 1) };
}

/** Avalia usuário e senha sempre, para não revelar pelo tempo de resposta qual dos dois está errado. */
const matches = (given: Credentials, expected: Credentials) => {
  const userOk = safeEqual(given.username, expected.username);
  const passOk = safeEqual(given.password, expected.password);
  return userOk && passOk;
};

function authenticate(header: string | null, auth: NonNullable<AuthConfig>): Session | null {
  const given = parseBasicAuth(header) ?? { username: '', password: '' };
  const isAdmin = matches(given, auth.admin);
  const isViewer = auth.viewer ? matches(given, auth.viewer) : false;
  if (isAdmin) return { user: given.username, role: 'admin' };
  if (isViewer) return { user: given.username, role: 'viewer' };
  return null;
}

/**
 * Autenticação HTTP Basic (opcional, com perfis admin/leitor) e proteção CSRF para a API.
 * Rotas públicas passam sem sessão (`session: null`).
 */
export function checkRequest(
  request: { method: string; pathname: string; headers: { get(name: string): string | null } },
  auth: AuthConfig,
): GuardResult {
  if (PUBLIC_PATHS.has(request.pathname)) return { ok: true, session: null };

  const session = auth ? authenticate(request.headers.get('authorization'), auth) : ANONYMOUS;
  if (!session) return { ok: false, status: 401, error: msg('auth.required') };

  if (request.pathname.startsWith('/api/') && !SAFE_METHODS.has(request.method) && request.headers.get(CSRF_HEADER) !== CSRF_VALUE) {
    return { ok: false, status: 403, error: msg('auth.csrf', { header: CSRF_HEADER, value: CSRF_VALUE }) };
  }
  return { ok: true, session };
}

/** Lê as credenciais do ambiente (o proxy não passa pelo container; a validação completa fica em `loadConfig`). */
export function authFromEnv(env: Record<string, string | undefined>): AuthConfig {
  const pair = (user: string | undefined, pass: string | undefined) =>
    user?.trim() && pass?.trim() ? { username: user.trim(), password: pass.trim() } : null;
  const admin = pair(env.AUTH_USERNAME, env.AUTH_PASSWORD);
  if (!admin) return null;
  return { admin, viewer: pair(env.AUTH_VIEWER_USERNAME, env.AUTH_VIEWER_PASSWORD) };
}

/**
 * Sessão repassada pelo proxy. Sem os headers (o proxy não rodou), falha de forma segura:
 * com autenticação configurada, vira leitor; sem ela, é o admin anônimo.
 */
export function readSession(headers: { get(name: string): string | null }, authConfigured: boolean): Session {
  const role = headers.get(SESSION_ROLE_HEADER);
  const user = headers.get(SESSION_USER_HEADER);
  if (user && isRole(role)) return { user: safeDecode(user), role };
  return authConfigured ? { user: 'unknown', role: 'viewer' } : ANONYMOUS;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
