import { createHash, timingSafeEqual } from 'node:crypto';
import { msg, type Message } from '@/i18n';

/** Header exigido em requisições que alteram estado: navegadores não o enviam em requisições cross-site sem CORS (proteção CSRF). */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'rabbitmq-flow';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Rotas sem autenticação (healthcheck de orquestradores). */
const PUBLIC_PATHS = new Set(['/api/health']);

export interface Credentials {
  username: string;
  password: string;
}

export type GuardResult = { ok: true } | { ok: false; status: 401 | 403; error: Message };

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

/** Autenticação HTTP Basic (opcional) e proteção CSRF para a API. */
export function checkRequest(
  request: { method: string; pathname: string; headers: { get(name: string): string | null } },
  expected: Credentials | null,
): GuardResult {
  if (PUBLIC_PATHS.has(request.pathname)) return { ok: true };

  if (expected) {
    const given = parseBasicAuth(request.headers.get('authorization'));
    // Avalia os dois campos sempre, para não revelar qual deles está errado pelo tempo de resposta.
    const userOk = safeEqual(given?.username ?? '', expected.username);
    const passOk = safeEqual(given?.password ?? '', expected.password);
    if (!given || !userOk || !passOk) return { ok: false, status: 401, error: msg('auth.required') };
  }

  if (request.pathname.startsWith('/api/') && !SAFE_METHODS.has(request.method) && request.headers.get(CSRF_HEADER) !== CSRF_VALUE) {
    return { ok: false, status: 403, error: msg('auth.csrf', { header: CSRF_HEADER, value: CSRF_VALUE }) };
  }
  return { ok: true };
}

export function credentialsFromEnv(env: Record<string, string | undefined>): Credentials | null {
  const username = env.AUTH_USERNAME?.trim();
  const password = env.AUTH_PASSWORD?.trim();
  return username && password ? { username, password } : null;
}
