import { describe, expect, it } from 'vitest';
import { raw } from '@/i18n';
import { AppError, isAppError } from './errors';

describe('AppError', () => {
  it('é reconhecido mesmo vindo de outra cópia do módulo', () => {
    const foreign = Object.assign(new Error('x'), { [Symbol.for('rabbitmq-flow.app-error')]: true, code: 'NOT_FOUND' });
    expect(isAppError(foreign)).toBe(true);
    expect(isAppError(AppError.notFound(raw('y')))).toBe(true);
    expect(isAppError(new Error('z'))).toBe(false);
  });
});
