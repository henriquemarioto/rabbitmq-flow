import { NextResponse, type NextRequest } from 'next/server';
import { format, LOCALE_COOKIE, resolveLocale } from './i18n';
import { authFromEnv, checkRequest, SESSION_ROLE_HEADER, SESSION_USER_HEADER } from './server/http/request-guard';

/**
 * Executado antes de cada requisição: autenticação (opcional, com perfis) e proteção CSRF.
 * Repassa a sessão às rotas em headers próprios, sempre descartando os que vieram do cliente.
 */
export function proxy(request: NextRequest) {
  const result = checkRequest({ method: request.method, pathname: request.nextUrl.pathname, headers: request.headers }, authFromEnv(process.env));
  if (!result.ok) {
    const headers: Record<string, string> = result.status === 401 ? { 'WWW-Authenticate': 'Basic realm="RabbitMQ Flow", charset="UTF-8"' } : {};
    const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE)?.value);
    return NextResponse.json({ error: format(locale, result.error) }, { status: result.status, headers });
  }

  const headers = new Headers(request.headers);
  headers.delete(SESSION_USER_HEADER);
  headers.delete(SESSION_ROLE_HEADER);
  if (result.session) {
    // Nomes de usuário podem ter caracteres fora de ASCII; headers não.
    headers.set(SESSION_USER_HEADER, encodeURIComponent(result.session.user));
    headers.set(SESSION_ROLE_HEADER, result.session.role);
  }
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Assets estáticos ficam de fora (não contêm dados).
  matcher: ['/((?!_next/static|_next/image|icon.svg|favicon.ico).*)'],
};
