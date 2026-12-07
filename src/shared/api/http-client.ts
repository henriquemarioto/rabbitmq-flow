import type { ApiErrorBody, ApiErrorCode } from '@/shared/contracts';
import { CONNECTION_ID_HEADER, CONNECTION_SESSION_HEADER, CONNECTION_VHOST_HEADER } from './headers';

/**
 * Cliente HTTP da interface. Junto com as pastas `api/` das features, é o único lugar que chama `fetch`.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Código que a interface trata de forma específica (sem conexão, conexão trocada). */
    readonly code: ApiErrorCode | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const BASE_URL = '/api';

/** Conexão (e sessão) que a tela está mostrando. */
export interface ViewedConnection {
  id: string;
  vhost: string;
  /** Epoch da sessão (`settings.connection.epoch`). */
  epoch: string;
}

/** Conexão que a tela está mostrando; vai em toda requisição para o servidor recusar escritas na conexão errada. */
let viewing: ViewedConnection | null = null;
type ConnectionErrorListener = (code: ApiErrorCode) => void;
let onConnectionError: ConnectionErrorListener | null = null;

/** Define (ou limpa) a conexão que a tela atual está mostrando. */
export function setViewedConnection(connection: ViewedConnection | null): void {
  viewing = connection;
}

/** Chamado quando o servidor responde que não há conexão ativa ou que ela mudou. */
export function setConnectionErrorListener(listener: ConnectionErrorListener | null): void {
  onConnectionError = listener;
}

export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      // Exigido pelo servidor em escritas (proteção CSRF, ver src/server/http/request-guard.ts).
      'X-Requested-With': 'rabbitmq-flow',
      ...(viewing
        ? { [CONNECTION_ID_HEADER]: viewing.id, [CONNECTION_VHOST_HEADER]: encodeURIComponent(viewing.vhost), [CONNECTION_SESSION_HEADER]: viewing.epoch }
        : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data as ApiErrorBody | null;
    const code = error?.code ?? null;
    if (code) onConnectionError?.(code);
    throw new ApiError(error?.error ?? `${response.status} ${response.statusText}`, response.status, code);
  }
  return data as T;
}
