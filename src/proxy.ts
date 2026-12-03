import { NextResponse, type NextRequest } from 'next/server';
import { format, LOCALE_COOKIE, resolveLocale } from './i18n';
import { checkRequest, credentialsFromEnv } from './server/http/request-guard';

/** Executado antes de cada requisição: autenticação (opcional) e proteção CSRF. */
export function proxy(request: NextRequest) {
  const result = checkRequest(
    { method: request.method, pathname: request.nextUrl.pathname, headers: request.headers },
    credentialsFromEnv(process.env),
  );
  if (result.ok) return NextResponse.next();
  const headers: Record<string, string> = result.status === 401 ? { 'WWW-Authenticate': 'Basic realm="RabbitMQ Flow", charset="UTF-8"' } : {};
  const locale = resolveLocale(request.cookies.get(LOCALE_COOKIE)?.value);
  return NextResponse.json({ error: format(locale, result.error) }, { status: result.status, headers });
}

export const config = {
  // Assets estáticos ficam de fora (não contêm dados).
  matcher: ['/((?!_next/static|_next/image|icon.svg|favicon.ico).*)'],
};
