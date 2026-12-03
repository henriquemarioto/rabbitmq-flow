/**
 * Erros de negócio. Cada camada externa decide como representá-los
 * (ex.: a camada HTTP traduz `code` para status code).
 */
export type ErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'PRECONDITION' | 'FORBIDDEN' | 'UPSTREAM';

/**
 * Marca global: o mesmo módulo pode ser carregado em mais de um bundle (ex.: instrumentation
 * e route handlers do Next.js), e aí `instanceof` falha entre as cópias da classe.
 */
const APP_ERROR = Symbol.for('rabbitmq-playground.app-error');

export class AppError extends Error {
  readonly [APP_ERROR] = true;

  constructor(
    readonly code: ErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AppError';
  }

  static validation(message: string): AppError {
    return new AppError('VALIDATION', message);
  }

  static notFound(message: string): AppError {
    return new AppError('NOT_FOUND', message);
  }

  static precondition(message: string): AppError {
    return new AppError('PRECONDITION', message);
  }

  /** Operação recusada pelas regras de proteção do broker. */
  static forbidden(message: string): AppError {
    return new AppError('FORBIDDEN', message);
  }

  static upstream(message: string, cause?: unknown): AppError {
    return new AppError('UPSTREAM', message, { cause });
  }
}

export const isAppError = (value: unknown): value is AppError =>
  typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[APP_ERROR] === true;
