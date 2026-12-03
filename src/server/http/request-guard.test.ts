import { describe, expect, it } from 'vitest';
import {
  authFromEnv,
  checkRequest,
  CSRF_HEADER,
  CSRF_VALUE,
  parseBasicAuth,
  readSession,
  SESSION_ROLE_HEADER,
  SESSION_USER_HEADER,
  type AuthConfig,
} from './request-guard';

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
const headersOf = (headers: Record<string, string>) => ({ get: (name: string) => headers[name.toLowerCase()] ?? null });
const req = (method: string, pathname: string, headers: Record<string, string> = {}) => ({ method, pathname, headers: headersOf(headers) });

const auth: AuthConfig = { admin: { username: 'admin', password: 'p:ss' }, viewer: { username: 'ops', password: 'look' } };

describe('request guard', () => {
  it('decodifica Basic auth com ":" na senha', () => {
    expect(parseBasicAuth(basic('admin', 'p:ss'))).toEqual({ username: 'admin', password: 'p:ss' });
    expect(parseBasicAuth('Bearer x')).toBeNull();
  });

  it('exige credenciais quando configuradas e resolve o perfil', () => {
    expect(checkRequest(req('GET', '/'), auth)).toMatchObject({ ok: false, status: 401 });
    expect(checkRequest(req('GET', '/', { authorization: basic('admin', 'errada') }), auth)).toMatchObject({ status: 401 });
    // senha do leitor com o usuário do admin não vale
    expect(checkRequest(req('GET', '/', { authorization: basic('admin', 'look') }), auth)).toMatchObject({ status: 401 });
    expect(checkRequest(req('GET', '/', { authorization: basic('admin', 'p:ss') }), auth)).toEqual({ ok: true, session: { user: 'admin', role: 'admin' } });
    expect(checkRequest(req('GET', '/', { authorization: basic('ops', 'look') }), auth)).toEqual({ ok: true, session: { user: 'ops', role: 'viewer' } });
  });

  it('sem autenticação configurada, todos são o admin anônimo', () => {
    expect(checkRequest(req('GET', '/'), null)).toEqual({ ok: true, session: { user: 'anonymous', role: 'admin' } });
  });

  it('probes são públicos', () => {
    expect(checkRequest(req('GET', '/api/health'), auth)).toEqual({ ok: true, session: null });
    expect(checkRequest(req('GET', '/api/ready'), auth)).toEqual({ ok: true, session: null });
  });

  it('exige o header anti-CSRF em escritas na API', () => {
    expect(checkRequest(req('POST', '/api/reset'), null)).toMatchObject({ ok: false, status: 403 });
    expect(checkRequest(req('POST', '/api/reset', { [CSRF_HEADER]: CSRF_VALUE }), null)).toMatchObject({ ok: true });
    expect(checkRequest(req('GET', '/api/topology'), null)).toMatchObject({ ok: true });
  });
});

describe('sessão repassada pelo proxy', () => {
  it('lê usuário (codificado) e perfil', () => {
    const headers = headersOf({ [SESSION_USER_HEADER]: encodeURIComponent('joão'), [SESSION_ROLE_HEADER]: 'viewer' });
    expect(readSession(headers, true)).toEqual({ user: 'joão', role: 'viewer' });
  });

  it('sem headers válidos, falha de forma segura', () => {
    expect(readSession(headersOf({}), true)).toEqual({ user: 'unknown', role: 'viewer' });
    expect(readSession(headersOf({ [SESSION_USER_HEADER]: 'x', [SESSION_ROLE_HEADER]: 'root' }), true)).toMatchObject({ role: 'viewer' });
    expect(readSession(headersOf({}), false)).toEqual({ user: 'anonymous', role: 'admin' });
  });
});

describe('authFromEnv', () => {
  it('leitor só existe junto com o admin', () => {
    expect(authFromEnv({})).toBeNull();
    expect(authFromEnv({ AUTH_VIEWER_USERNAME: 'ops', AUTH_VIEWER_PASSWORD: 'x' })).toBeNull();
    expect(authFromEnv({ AUTH_USERNAME: 'a', AUTH_PASSWORD: 'b' })).toEqual({ admin: { username: 'a', password: 'b' }, viewer: null });
    expect(authFromEnv({ AUTH_USERNAME: 'a', AUTH_PASSWORD: 'b', AUTH_VIEWER_USERNAME: 'v', AUTH_VIEWER_PASSWORD: 'w' })?.viewer).toEqual({
      username: 'v',
      password: 'w',
    });
  });
});
