import { format, raw, type Message } from '@/i18n';

/**
 * Erros de negócio. Cada camada externa decide como representá-los
 * (ex.: a camada HTTP traduz `code` para status code e `detail` para o idioma do usuário).
 */
export type ErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'PRECONDITION' | 'FORBIDDEN' | 'UPSTREAM' | 'NO_CONNECTION' | 'CONNECTION_CHANGED';

/**
 * Marca global: o mesmo módulo pode ser carregado em mais de um bundle (ex.: instrumentation
 * e route handlers do Next.js), e aí `instanceof` falha entre as cópias da classe.
 */
const APP_ERROR = Symbol.for('rabbitmq-flow.app-error');

export class AppError extends Error {
  readonly [APP_ERROR] = true;

  constructor(
    readonly code: ErrorCode,
    /** Mensagem traduzível; `message` (Error) guarda a versão em inglês para logs. */
    readonly detail: Message,
    options?: ErrorOptions,
  ) {
    super(format('en', detail), options);
    this.name = 'AppError';
  }

  static validation(detail: Message): AppError {
    return new AppError('VALIDATION', detail);
  }

  static notFound(detail: Message): AppError {
    return new AppError('NOT_FOUND', detail);
  }

  static precondition(detail: Message): AppError {
    return new AppError('PRECONDITION', detail);
  }

  /** Operação recusada pelas regras de proteção do broker. */
  static forbidden(detail: Message): AppError {
    return new AppError('FORBIDDEN', detail);
  }

  static upstream(detail: Message, cause?: unknown): AppError {
    return new AppError('UPSTREAM', detail, { cause });
  }

  /** Nenhuma conexão ativa: a interface volta para a tela de conexões. */
  static noConnection(detail: Message): AppError {
    return new AppError('NO_CONNECTION', detail);
  }

  /** A escrita foi feita para outra conexão (ou vhost) que não a ativa: a interface recarrega. */
  static connectionChanged(detail: Message): AppError {
    return new AppError('CONNECTION_CHANGED', detail);
  }
}

export const isAppError = (value: unknown): value is AppError =>
  typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[APP_ERROR] === true;

/** Mensagem de qualquer erro: a traduzível de um `AppError` ou o texto original. */
export const errorMessage = (error: unknown): Message =>
  isAppError(error) ? error.detail : raw((error as Error)?.message ?? String(error));


/**
 * A conexão AMQP foi fechada de propósito (troca de conexão ou desligamento).
 * Não é falha do usuário: quem recebe não deve desfazer a intenção gravada (running/autoStart).
 */
export const isConnectionClosed = (error: unknown): boolean => isAppError(error) && error.detail.key === 'connection.closed';
