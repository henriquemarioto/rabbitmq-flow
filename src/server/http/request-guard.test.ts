import { describe, expect, it } from 'vitest';
import { checkRequest, CSRF_HEADER, CSRF_VALUE, parseBasicAuth } from './request-guard';

const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
const req = (method: string, pathname: string, headers: Record<string, string> = {}) => ({
  method,
  pathname,
  headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
});
const creds = { username: 'admin', password: 'p:ss' };

describe('request guard', () => {
  it('decodifica Basic auth com ":" na senha', () => {
    expect(parseBasicAuth(basic('admin', 'p:ss'))).toEqual(creds);
    expect(parseBasicAuth('Bearer x')).toBeNull();
  });

  it('exige credenciais quando configuradas', () => {
    expect(checkRequest(req('GET', '/'), creds)).toMatchObject({ ok: false, status: 401 });
    expect(checkRequest(req('GET', '/', { authorization: basic('admin', 'errada') }), creds)).toMatchObject({ status: 401 });
    expect(checkRequest(req('GET', '/', { authorization: basic('admin', 'p:ss') }), creds)).toEqual({ ok: true });
  });

  it('healthcheck é público', () => {
    expect(checkRequest(req('GET', '/api/health'), creds)).toEqual({ ok: true });
  });

  it('exige o header anti-CSRF em escritas na API', () => {
    expect(checkRequest(req('POST', '/api/reset'), null)).toMatchObject({ ok: false, status: 403 });
    expect(checkRequest(req('POST', '/api/reset', { [CSRF_HEADER]: CSRF_VALUE }), null)).toEqual({ ok: true });
    expect(checkRequest(req('GET', '/api/topology'), null)).toEqual({ ok: true });
  });
});
