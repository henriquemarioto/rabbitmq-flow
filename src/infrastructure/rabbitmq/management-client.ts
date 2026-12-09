import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import { fetchTransport, type HttpResponse, type HttpTransport } from './http-transport';

export type HttpMethod = 'GET' | 'PUT' | 'POST' | 'DELETE';

export interface ManagementClientOptions {
  url: string;
  user: string;
  password: string;
  vhost: string;
  timeoutMs: number;
  /** Transporte HTTP (padrão: `fetch`); um transporte próprio permite CA personalizada no TLS. */
  transport?: HttpTransport;
}

/** Cliente mínimo da HTTP API do plugin de Management do RabbitMQ. */
export class ManagementClient {
  private readonly authorization: string;
  private readonly transport: HttpTransport;
  readonly vhost: string;

  constructor(private readonly options: ManagementClientOptions) {
    this.authorization = `Basic ${Buffer.from(`${options.user}:${options.password}`).toString('base64')}`;
    this.vhost = encodeURIComponent(options.vhost);
    this.transport = options.transport ?? fetchTransport;
  }

  async request<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    let response: HttpResponse;
    try {
      response = await this.transport(`${this.options.url}/api${path}`, {
        method,
        headers: { Authorization: this.authorization, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        timeoutMs: this.options.timeoutMs,
      });
    } catch (error) {
      const name = (error as Error)?.name;
      const key = name === 'TimeoutError' ? 'management.timeout' : name === 'ResponseTooLargeError' ? 'management.tooLarge' : 'management.unavailable';
      throw AppError.upstream(msg(key), error);
    }
    if (response.status === 201 || response.status === 204) return null as T;

    const data = parseJson(response.text);
    if (response.status < 200 || response.status >= 300) throw this.toError(response, data);
    return data as T;
  }

  private toError(response: HttpResponse, data: unknown): AppError {
    const reason = String((isRecord(data) && (data.reason ?? data.error)) || response.statusText);
    if (response.status === 404) return AppError.notFound(msg('management.notFound', { reason }));
    if (response.status === 401) return AppError.upstream(msg('management.unauthorized'));
    if (response.status === 403) return AppError.forbidden(msg('management.forbidden', { reason }));
    // 3xx (redirecionamento não seguido) também é problema do outro lado.
    if (response.status >= 500 || response.status < 400) return AppError.upstream(msg('management.error', { reason }));
    return AppError.validation(msg('management.error', { reason }));
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
