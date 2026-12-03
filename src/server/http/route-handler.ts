import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError, type ZodType, z } from 'zod';
import type { AuditOutcome } from '@/application/ports';
import type { Session } from '@/domain/access';
import { AppError, isAppError, type ErrorCode } from '@/domain/shared/errors';
import { format, isMessageKey, LOCALE_COOKIE, msg, resolveLocale, translate, type Locale } from '@/i18n';
import type { ApiErrorBody } from '@/shared/contracts';
import { getContainer, type Container } from '../container';
import { readSession } from './request-guard';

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
  /** Quem fez a requisição (definido pelo proxy). */
  session: Session;
}

type Handler<P> = (ctx: HandlerContext<P>) => Promise<unknown> | unknown;

export interface RouteOptions {
  /** Permite o método mesmo com READ_ONLY=true (ex.: salvar posições no canvas). Leitores continuam bloqueados. */
  allowInReadOnly?: boolean;
  /** Trata um GET como escrita (ex.: espiar mensagens faz get + requeue e altera a fila). */
  writes?: boolean;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
type RouteSegment<P> = { params: Promise<P> };

/**
 * Adapta um caso de uso a um Route Handler do Next.js:
 * injeta o container, serializa a resposta e traduz erros em status HTTP.
 */
export function route<P = Record<string, never>>(handler: Handler<P>, options: RouteOptions = {}) {
  return async (request: Request, segment?: RouteSegment<P>): Promise<Response> => {
    const writes = options.writes === true || !SAFE_METHODS.has(request.method);
    let app: Container | null = null;
    let session: Session | null = null;
    let response: Response;
    try {
      app = getContainer();
      session = readSession(request.headers, app.config.auth !== null);
      void app.lifecycle.start();
      if (writes) {
        if (session.role === 'viewer') throw AppError.forbidden(msg('access.viewer'));
        if (!options.allowInReadOnly) app.guard.assertWritable();
      }
      const params = (segment ? await segment.params : {}) as P;
      const result = await handler({ request, params, app, session });
      // Handlers que precisam de status próprio (ex.: readiness 503) devolvem a Response pronta.
      response = result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      response = toErrorResponse(error, requestLocale(request));
    }
    if (writes && app && session) {
      app.audit.record({
        ts: new Date().toISOString(),
        user: session.user,
        role: session.role,
        method: request.method,
        path: safePath(request.url),
        outcome: auditOutcome(response.status),
        status: response.status,
      });
    }
    return response;
  };
}

const auditOutcome = (status: number): AuditOutcome => (status < 400 ? 'ok' : status === 401 || status === 403 || status === 409 ? 'denied' : 'error');

/** Caminho legível, sem query string (que pode trazer dados digitados pelo usuário). */
function safePath(url: string): string {
  const { pathname } = new URL(url);
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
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
    return json({ error: message, details: z.flattenError(error, (issue) => text(issue.message)) }, 400);
  }
  if (isAppError(error)) return json({ error: format(locale, error.detail) }, STATUS_BY_CODE[error.code]);
  // Erros inesperados podem carregar detalhes internos: o cliente recebe uma mensagem genérica.
  console.error(error);
  return json({ error: translate(locale, 'error.internal') }, 500);
}

const json = (body: ApiErrorBody, status: number) => NextResponse.json(body, { status });
