import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError, type ZodType, z } from 'zod';
import { isAppError, type ErrorCode } from '@/domain/shared/errors';
import { format, isMessageKey, LOCALE_COOKIE, resolveLocale, translate, type Locale } from '@/i18n';
import type { ApiErrorBody } from '@/shared/contracts';
import { getContainer, type Container } from '../container';

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION: 400,
  PRECONDITION: 409,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  UPSTREAM: 502,
};

export interface HandlerContext<P> {
  request: Request;
  params: P;
  app: Container;
}

type Handler<P> = (ctx: HandlerContext<P>) => Promise<unknown> | unknown;

export interface RouteOptions {
  /** Permite o método mesmo com READ_ONLY=true (ex.: salvar posições no canvas). */
  allowInReadOnly?: boolean;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
type RouteSegment<P> = { params: Promise<P> };

/**
 * Adapta um caso de uso a um Route Handler do Next.js:
 * injeta o container, serializa a resposta e traduz erros em status HTTP.
 */
export function route<P = Record<string, never>>(handler: Handler<P>, options: RouteOptions = {}) {
  return async (request: Request, segment?: RouteSegment<P>): Promise<Response> => {
    try {
      const app = getContainer();
      void app.lifecycle.start();
      if (!SAFE_METHODS.has(request.method) && !options.allowInReadOnly) app.guard.assertWritable();
      const params = (segment ? await segment.params : {}) as P;
      const result = await handler({ request, params, app });
      return NextResponse.json(result ?? { ok: true });
    } catch (error) {
      return toErrorResponse(error, requestLocale(request));
    }
  };
}

export async function readBody<T extends ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  const raw: unknown = await request.json().catch(() => ({}));
  return schema.parse(raw ?? {});
}

export function readQuery<T extends ZodType>(request: Request, schema: T): z.output<T> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

/** Idioma do usuário (cookie definido pela interface); inglês por padrão. */
export function requestLocale(request: Request): Locale {
  const cookie = request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim().split('='))
    .find(([name]) => name === LOCALE_COOKIE)?.[1];
  return resolveLocale(cookie);
}

function toErrorResponse(error: unknown, locale: Locale): Response {
  if (error instanceof ZodError) {
    // Mensagens próprias dos schemas são chaves de tradução; as do zod já vêm em inglês.
    const text = (m: string) => (isMessageKey(m) ? translate(locale, m) : m);
    const message = error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${text(i.message)}` : text(i.message))).join('; ');
    return json({ error: message, details: z.flattenError(error) }, 400);
  }
  if (isAppError(error)) return json({ error: format(locale, error.detail) }, STATUS_BY_CODE[error.code]);
  // Erros inesperados podem carregar detalhes internos: o cliente recebe uma mensagem genérica.
  console.error(error);
  return json({ error: translate(locale, 'error.internal') }, 500);
}

const json = (body: ApiErrorBody, status: number) => NextResponse.json(body, { status });
