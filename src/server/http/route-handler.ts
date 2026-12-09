import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError, type ZodType, z } from 'zod';
import type { AuditOutcome, AuditTarget } from '@/application/ports';
import type { Session } from '@/domain/access';
import { AppError, isAppError, type ErrorCode } from '@/domain/shared/errors';
import { format, isMessageKey, LOCALE_COOKIE, msg, resolveLocale, translate, type Locale } from '@/i18n';
import type { ConnectionSession } from '@/application/connections/connection-session';
import { redactCredentials } from '@/domain/connections';
import { CONNECTION_ID_HEADER, CONNECTION_SESSION_HEADER, CONNECTION_VHOST_HEADER } from '@/shared/api/headers';
import type { ApiErrorBody } from '@/shared/contracts';
import { getContainer, type Container } from '../container';
import { CSRF_HEADER, CSRF_VALUE, readSession } from './request-guard';

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION: 400,
  PRECONDITION: 409,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  UPSTREAM: 502,
  NO_CONNECTION: 409,
  CONNECTION_CHANGED: 409,
};

interface BaseContext<P> {
  request: Request;
  params: P;
  app: Container;
  /** Quem fez a requisição (definido pelo proxy). */
  session: Session;
  /** Registra na auditoria outra conexão acessada pela requisição (ex.: o lado direito do diff). */
  auditTarget(target: AuditTarget): void;
}

/** Contexto das rotas do broker: sempre há uma conexão ativa. */
export interface HandlerContext<P> extends BaseContext<P> {
  /** Sessão da conexão ativa (guard, serviços e adaptadores do broker). */
  conn: ConnectionSession;
}

/** Contexto das rotas do app (conexões, saúde, eventos): podem rodar sem conexão ativa. */
export interface AppHandlerContext<P> extends BaseContext<P> {
  conn: ConnectionSession | null;
}

type Handler<C> = (ctx: C) => Promise<unknown> | unknown;

export interface RouteOptions {
  /** Permite o método mesmo com a conexão em modo leitura (ex.: salvar posições no canvas). Leitores continuam bloqueados. */
  allowInReadOnly?: boolean;
  /** Trata um GET como escrita (ex.: espiar mensagens faz get + requeue e altera a fila). */
  writes?: boolean;
  /** Só administradores, inclusive em leituras (ex.: saúde do broker, diff com outra conexão salva). */
  adminOnly?: boolean;
  /** Registra também leituras na auditoria (ex.: o diff usa as credenciais salvas de outra conexão). */
  audit?: boolean;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
type RouteSegment<P> = { params: Promise<P> };

/**
 * Adapta um caso de uso do broker a um Route Handler do Next.js:
 * exige uma conexão ativa (senão 409 `NO_CONNECTION`), exige que escritas venham para a conexão
 * que o cliente está vendo (senão 409 `CONNECTION_CHANGED`), aplica o modo leitura dela em escritas,
 * serializa a resposta e traduz erros em status HTTP.
 */
export function route<P = Record<string, never>>(handler: Handler<HandlerContext<P>>, options: RouteOptions = {}) {
  return handle<P>(options, ({ conn, ...ctx }, writes) => {
    if (!conn) throw AppError.noConnection(msg('connection.noneActive'));
    if (writes) assertSameConnection(ctx.request, conn);
    if (writes && !options.allowInReadOnly) conn.guard.assertWritable();
    return handler({ ...ctx, conn });
  });
}

/**
 * Outra aba (ou outro usuário) pode ter trocado a conexão ou o vhost ativo: uma escrita pensada
 * para o broker de teste nunca pode cair no de produção. O cliente diz qual conexão está vendo;
 * sem os headers, ou com outra conexão, a escrita é recusada. O epoch cobre a edição da conexão
 * ativa (mesmo id e vhost, mas credenciais ou proteções novas): a aba antiga precisa recarregar.
 */
function assertSameConnection(request: Request, conn: ConnectionSession): void {
  const id = request.headers.get(CONNECTION_ID_HEADER);
  const vhost = decodeHeader(request.headers.get(CONNECTION_VHOST_HEADER));
  const epoch = request.headers.get(CONNECTION_SESSION_HEADER);
  if (id !== conn.id || vhost !== conn.vhost || epoch !== conn.connection.epoch) throw AppError.connectionChanged(msg('connection.changed'));
}

function decodeHeader(value: string | null): string | null {
  if (value === null) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/**
 * Rotas que não alteram o broker (gerenciar conexões, saúde, eventos): funcionam sem conexão ativa
 * e o modo leitura da conexão não se aplica. Escritas continuam negadas a leitores e auditadas.
 */
export function appRoute<P = Record<string, never>>(handler: Handler<AppHandlerContext<P>>, options: RouteOptions = {}) {
  return handle<P>(options, (ctx) => handler(ctx));
}

/** Núcleo comum: sessão, perfil leitor, auditoria e tradução de erros. */
function handle<P>(options: RouteOptions, run: (ctx: AppHandlerContext<P>, writes: boolean) => Promise<unknown> | unknown) {
  return async (request: Request, segment?: RouteSegment<P>): Promise<Response> => {
    const writes = options.writes === true || !SAFE_METHODS.has(request.method);
    let app: Container | null = null;
    let session: Session | null = null;
    let conn: ConnectionSession | null = null;
    let target: AuditTarget | null = null;
    let response: Response;
    try {
      app = getContainer();
      session = readSession(request.headers, app.config.auth !== null);
      // A restauração da conexão no boot é assíncrona: a primeira requisição espera por ela.
      await app.ready.catch(() => undefined);
      conn = app.active.current();
      void conn?.lifecycle.start();
      // O proxy só exige o header anti-CSRF em métodos não seguros. GETs que alteram algo, são só de
      // administrador ou ficam na auditoria também o exigem: um link ou <img> de outro site não pode
      // dispará-los com as credenciais Basic guardadas pelo navegador.
      if ((options.writes || options.adminOnly || options.audit) && request.headers.get(CSRF_HEADER) !== CSRF_VALUE) {
        throw AppError.forbidden(msg('auth.csrf', { header: CSRF_HEADER, value: CSRF_VALUE }));
      }
      if (writes && session.role === 'viewer') throw AppError.forbidden(msg('access.viewer'));
      if (options.adminOnly && session.role === 'viewer') throw AppError.forbidden(msg('access.adminOnly'));
      const params = (segment ? await segment.params : {}) as P;
      const auditTarget = (value: AuditTarget) => void (target = value);
      const result = await run({ request, params, app, session, conn, auditTarget }, writes);
      // Handlers que precisam de status próprio (ex.: readiness 503) devolvem a Response pronta.
      response = result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (error) {
      response = toErrorResponse(error, requestLocale(request));
    }
    if ((writes || options.audit === true) && app && session) {
      app.audit.record({
        ts: new Date().toISOString(),
        user: session.user,
        role: session.role,
        method: request.method,
        path: safePath(request.url),
        outcome: auditOutcome(response.status),
        status: response.status,
        // Em qual broker a ação aconteceu (a conexão ativa no início da requisição).
        ...(conn ? { connection: conn.id, vhost: conn.vhost } : {}),
        ...(target ? { target } : {}),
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
  if (isAppError(error)) {
    const body: ApiErrorBody = { error: format(locale, error.detail) };
    // A interface volta para a tela de conexões (sem conexão) ou recarrega (conexão trocada).
    if (error.code === 'NO_CONNECTION' || error.code === 'CONNECTION_CHANGED') body.code = error.code;
    return json(body, STATUS_BY_CODE[error.code]);
  }
  // Erros inesperados podem carregar detalhes internos: o cliente recebe uma mensagem genérica,
  // e o log nunca mostra senhas de URLs (amqplib e fetch às vezes as incluem na mensagem).
  console.error(redactCredentials(String((error as Error)?.stack ?? error)));
  return json({ error: translate(locale, 'error.internal') }, 500);
}

const json = (body: ApiErrorBody, status: number) => NextResponse.json(body, { status });
