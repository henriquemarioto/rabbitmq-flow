import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';

export type HttpMethod = 'GET' | 'PUT' | 'POST' | 'DELETE';

export interface ManagementClientOptions {
  url: string;
  user: string;
  password: string;
  vhost: string;
  timeoutMs: number;
}

/** Cliente mínimo da HTTP API do plugin de Management do RabbitMQ. */
export class ManagementClient {
  private readonly authorization: string;
  readonly vhost: string;

  constructor(private readonly options: ManagementClientOptions) {
    this.authorization = `Basic ${Buffer.from(`${options.user}:${options.password}`).toString('base64')}`;
    this.vhost = encodeURIComponent(options.vhost);
  }

  async request<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.options.url}/api${path}`, {
        method,
        headers: { Authorization: this.authorization, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      const timedOut = (error as Error)?.name === 'TimeoutError';
      throw AppError.upstream(msg(timedOut ? 'management.timeout' : 'management.unavailable'), error);
    }
    if (response.status === 201 || response.status === 204) return null as T;

    const text = await response.text();
    const data = parseJson(text);
    if (!response.ok) throw this.toError(response, data);
    return data as T;
  }

  private toError(response: Response, data: unknown): AppError {
    const reason = String((isRecord(data) && (data.reason ?? data.error)) || response.statusText);
    if (response.status === 404) return AppError.notFound(msg('management.notFound', { reason }));
    if (response.status === 401) return AppError.upstream(msg('management.unauthorized'));
    if (response.status === 403) return AppError.forbidden(msg('management.forbidden', { reason }));
    if (response.status >= 500) return AppError.upstream(msg('management.error', { reason }));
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
