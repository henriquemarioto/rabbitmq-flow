import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpTransport } from './http-transport';

let server: http.Server;
let base: string;

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/slow') return; // nunca responde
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

  it('estouro de tempo rejeita com TimeoutError', async () => {
    await expect(transport(`${base}/slow`, { method: 'GET', headers: {}, timeoutMs: 100 })).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});
