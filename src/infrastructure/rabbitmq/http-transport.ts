import http from 'node:http';
import https from 'node:https';

export interface HttpRequestInit {
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
}

export interface HttpResponse {
  status: number;
  statusText: string;
  text: string;
}

/** Faz uma requisição HTTP. Estouro de tempo rejeita com um erro de nome `TimeoutError` (como `AbortSignal.timeout`). */
export type HttpTransport = (url: string, init: HttpRequestInit) => Promise<HttpResponse>;

export interface TlsOptions {
  /** CA(s) em PEM para validar o servidor; `null` usa as CAs do sistema. */
  caPem: string | null;
  skipVerify: boolean;
}

/** Transporte padrão: `fetch` global (sem personalização de TLS). */
export const fetchTransport: HttpTransport = async (url, init) => {
  const response = await fetch(url, {
    method: init.method,
    headers: init.headers,
    body: init.body,
    cache: 'no-store',
    signal: AbortSignal.timeout(init.timeoutMs),
  });
  return { status: response.status, statusText: response.statusText, text: await response.text() };
};

const timeoutError = (): Error => Object.assign(new Error('The request timed out'), { name: 'TimeoutError' });

/**
 * Transporte sobre `node:http`/`node:https` para CA própria e "ignorar verificação".
 * O `fetch` do Node não aceita essas opções sem a dependência `undici`; este módulo evita a dependência.
 * Redirecionamentos não são seguidos (a Management API não redireciona; um 3xx vira erro de upstream).
 */
export function createHttpTransport(tls: TlsOptions): HttpTransport {
  // Um agente por transporte: reaproveita conexões keep-alive com as mesmas opções de TLS.
  const agent = new https.Agent({ keepAlive: true, ca: tls.caPem ?? undefined, rejectUnauthorized: !tls.skipVerify });
  return (url, init) =>
    new Promise<HttpResponse>((resolve, reject) => {
      const target = new URL(url);
      const isHttps = target.protocol === 'https:';
      const request = (isHttps ? https : http).request(target, {
        method: init.method,
        headers: init.body === undefined ? init.headers : { ...init.headers, 'Content-Length': String(Buffer.byteLength(init.body)) },
        ...(isHttps ? { agent } : {}),
      });
      // Prazo total da requisição (o timeout do socket só mede inatividade).
      const timer = setTimeout(() => request.destroy(timeoutError()), init.timeoutMs);
      request.on('response', (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => {
          clearTimeout(timer);
          resolve({ status: response.statusCode ?? 0, statusText: response.statusMessage ?? '', text: Buffer.concat(chunks).toString('utf8') });
        });
        response.on('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
      });
      request.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      if (init.body !== undefined) request.write(init.body);
      request.end();
    });
}
