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

function headers(hasBody: boolean): Record<string, string> {
  return {
    // Exigido pelo servidor em escritas e em leituras só de administrador ou auditadas
    // (proteção CSRF, ver src/server/http/request-guard.ts e route-handler.ts).
    'X-Requested-With': 'rabbitmq-flow',
    ...(viewing
      ? { [CONNECTION_ID_HEADER]: viewing.id, [CONNECTION_VHOST_HEADER]: encodeURIComponent(viewing.vhost), [CONNECTION_SESSION_HEADER]: viewing.epoch }
      : {}),
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function failure(response: Response): Promise<ApiError> {
  const error = (await response.json().catch(() => null)) as ApiErrorBody | null;
  const code = error?.code ?? null;
  if (code) onConnectionError?.(code);
  return new ApiError(error?.error ?? `${response.status} ${response.statusText}`, response.status, code);
}

export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: headers(body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) throw await failure(response);
  return (await response.json().catch(() => null)) as T;
}

/** Arquivo para baixar: o conteúdo e o nome sugerido pelo servidor (`Content-Disposition`). */
export interface DownloadedFile {
  blob: Blob;
  filename: string | null;
}

/**
 * GET de um arquivo com os mesmos headers das outras chamadas. Um `<a download>` não mandaria o
 * header anti-CSRF, que o servidor exige em leituras só de administrador.
 */
export async function download(path: string): Promise<DownloadedFile> {
  const response = await fetch(`${BASE_URL}${path}`, { method: 'GET', headers: headers(false), cache: 'no-store' });
  if (!response.ok) throw await failure(response);
  return { blob: await response.blob(), filename: filenameOf(response.headers.get('content-disposition')) };
}

/** Nome do arquivo em `attachment; filename="x.json"`. */
export function filenameOf(disposition: string | null): string | null {
  const match = disposition?.match(/filename="([^"]+)"/);
  return match?.[1] ?? null;
}
