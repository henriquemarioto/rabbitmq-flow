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

/** Transporte com recursos próprios (agente HTTPS): `close()` libera os sockets ociosos. */
export type ClosableHttpTransport = HttpTransport & { close(): void };

export interface HttpTransportOptions {
  maxBytes?: number;
  /**
   * Reaproveitar conexões (padrão `true`, para a sessão ativa). Leituras avulsas (diff, teste de conexão)
   * usam `false`: o socket fecha após cada resposta e nada fica aberto esperando o `close()`.
   */
  keepAlive?: boolean;
}

export interface TlsOptions {
  /** CA(s) em PEM para validar o servidor; `null` usa as CAs do sistema. */
  caPem: string | null;
  skipVerify: boolean;
}

/**
 * Tamanho máximo de uma resposta. Um servidor qualquer (URL digitada num teste de conexão, ou um broker
 * com milhares de filas) não pode encher a memória do processo; acima disso a leitura é abortada.
 */
export const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;

/** Erro de resposta grande demais (nome `ResponseTooLargeError`). */
export const responseTooLarge = (): Error =>
  Object.assign(new Error(`The response exceeded ${MAX_RESPONSE_BYTES / 1024 / 1024} MB`), { name: 'ResponseTooLargeError' });

/**
 * Transporte sobre o `fetch` global (sem personalização de TLS). Redirecionamentos não são seguidos:
 * o `fetch` reenviaria o header Authorization para o destino, e a Management API não redireciona
 * (o 3xx chega a quem chamou e vira erro de upstream).
 */
export function createFetchTransport(maxBytes = MAX_RESPONSE_BYTES): HttpTransport {
  return async (url, init) => {
    const response = await fetch(url, {
      method: init.method,
      headers: init.headers,
      body: init.body,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(init.timeoutMs),
    });
    return { status: response.status, statusText: response.statusText, text: await readCapped(response, maxBytes) };
  };
}

/** Transporte padrão: `fetch` global (sem personalização de TLS). */
export const fetchTransport: HttpTransport = createFetchTransport();

/** Lê o corpo até `maxBytes`; além disso cancela o stream (a conexão é liberada) e rejeita. */
async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length') ?? NaN);
  if (declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw responseTooLarge();
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw responseTooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const timeoutError = (): Error => Object.assign(new Error('The request timed out'), { name: 'TimeoutError' });

/**
 * Transporte sobre `node:http`/`node:https` para CA própria e "ignorar verificação".
 * O `fetch` do Node não aceita essas opções sem a dependência `undici`; este módulo evita a dependência.
 * Redirecionamentos não são seguidos (a Management API não redireciona; um 3xx vira erro de upstream),
 * e respostas acima de `maxBytes` são abortadas.
 */
export function createHttpTransport(tls: TlsOptions, options: HttpTransportOptions = {}): ClosableHttpTransport {
  const maxBytes = options.maxBytes ?? MAX_RESPONSE_BYTES;
  // Um agente por transporte: reaproveita conexões keep-alive com as mesmas opções de TLS.
  const agent = new https.Agent({ keepAlive: options.keepAlive ?? true, ca: tls.caPem ?? undefined, rejectUnauthorized: !tls.skipVerify });
  const transport: HttpTransport = (url, init) =>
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
        let total = 0;
        response.on('data', (chunk: Buffer) => {
          total += chunk.length;
          // Destruir a resposta fecha o socket e dispara 'error' nela (rejeita com este erro).
          if (total > maxBytes) response.destroy(responseTooLarge());
          else chunks.push(chunk);
        });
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
  // Sem isto, cada sessão descartada deixaria sockets keep-alive abertos até o servidor fechá-los.
  return Object.assign(transport, { close: () => agent.destroy() });
}
