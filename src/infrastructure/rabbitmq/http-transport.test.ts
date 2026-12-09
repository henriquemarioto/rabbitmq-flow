import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFetchTransport, createHttpTransport } from './http-transport';

let server: http.Server;
let base: string;

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/slow') return; // nunca responde
    if (request.url === '/redirect') {
      response.writeHead(302, { Location: `${base}/api/x` });
      return response.end();
    }
    if (request.url === '/big' || request.url === '/big-declared') {
      // Sem Content-Length (chunked) o limite vale durante a leitura; com ele, antes de ler.
      response.writeHead(200, request.url === '/big-declared' ? { 'Content-Length': '4096' } : {});
      const piece = 'x'.repeat(512);
      for (let i = 0; i < 8; i++) response.write(piece);
      return response.end();
    }
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      response.writeHead(request.url === '/missing' ? 404 : 200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ method: request.method, auth: request.headers.authorization ?? null, body }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('createHttpTransport', () => {
  const transport = createHttpTransport({ caPem: null, skipVerify: false });

  it('envia método, headers e corpo e devolve status e texto', async () => {
    const response = await transport(`${base}/api/x`, { method: 'PUT', headers: { Authorization: 'Basic x' }, body: '{"a":1}', timeoutMs: 2000 });
    expect(response.status).toBe(200);
    expect(JSON.parse(response.text)).toEqual({ method: 'PUT', auth: 'Basic x', body: '{"a":1}' });
  });

  it('status de erro não rejeita', async () => {
    expect((await transport(`${base}/missing`, { method: 'GET', headers: {}, timeoutMs: 2000 })).status).toBe(404);
  });

  it('close() destrói o agente HTTPS (sem sockets presos depois do descarte da sessão)', () => {
    const destroy = vi.spyOn(https.Agent.prototype, 'destroy');
    try {
      createHttpTransport({ caPem: null, skipVerify: true }, { keepAlive: false }).close();
      expect(destroy).toHaveBeenCalledTimes(1);
    } finally {
      destroy.mockRestore();
    }
  });

  it('estouro de tempo rejeita com TimeoutError', async () => {
    await expect(transport(`${base}/slow`, { method: 'GET', headers: {}, timeoutMs: 100 })).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});

describe.each([
  ['node:http', (max?: number) => createHttpTransport({ caPem: null, skipVerify: false }, max === undefined ? {} : { maxBytes: max })],
  ['fetch', (max?: number) => createFetchTransport(max)],
])('limites do transporte (%s)', (_name, make) => {
  it('não segue redirecionamentos: o 3xx volta para quem chamou', async () => {
    const response = await make()(`${base}/redirect`, { method: 'GET', headers: { Authorization: 'Basic x' }, timeoutMs: 2000 });
    expect(response.status).toBe(302);
  });

  it('resposta acima do limite é abortada', async () => {
    for (const path of ['/big', '/big-declared']) {
      await expect(make(1024)(`${base}${path}`, { method: 'GET', headers: {}, timeoutMs: 2000 })).rejects.toMatchObject({ name: 'ResponseTooLargeError' });
    }
  });

  it('resposta dentro do limite é lida inteira', async () => {
    const response = await make(8192)(`${base}/big`, { method: 'GET', headers: {}, timeoutMs: 2000 });
    expect(response.text).toHaveLength(4096);
  });
});
