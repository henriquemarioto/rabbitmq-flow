import type { ConnectionProbe, ProbeTarget } from '@/application/ports';
import {
  classifyAmqpError,
  classifyManagementStatus,
  redactCredentials,
  type ConnectionFailure,
  type ConnectionTls,
  type ManagementCheckResult,
} from '@/domain/connections';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import { createHttpTransport, fetchTransport, type HttpResponse, type HttpTransport } from './http-transport';

/** Escolhe o transporte para as opções de TLS da conexão. */
export type TransportFactory = (tls: ConnectionTls) => HttpTransport;

/** `fetch` quando o TLS é o padrão; `node:https` para CA própria ou "ignorar verificação". */
// Sem keep-alive: cada teste cria um transporte novo e nada guarda referência para fechá-lo depois.
export const defaultTransportFactory: TransportFactory = (tls) => (tls.caPem !== null || tls.skipVerify ? createHttpTransport(tls, { keepAlive: false }) : fetchTransport);

/** Falha de uma chamada, já classificada. */
class ProbeFailure extends Error {
  constructor(
    readonly failure: ConnectionFailure,
    detail: string,
  ) {
    super(detail);
  }
}

type Call = (path: string, notFound?: ConnectionFailure) => Promise<unknown>;

/**
 * Testa a Management API de uma conexão: credenciais (`/api/whoami`), versão (`/api/overview`)
 * e acesso ao vhost (`/api/exchanges/<vhost>`). Fala direto com o transporte HTTP (e não com o
 * `ManagementClient`) porque precisa do status HTTP para classificar a falha.
 */
export class ManagementProbe implements Pick<ConnectionProbe, 'testManagement' | 'listVhosts'> {
  constructor(private readonly transports: TransportFactory = defaultTransportFactory) {}

  async testManagement(target: ProbeTarget, timeoutMs: number): Promise<ManagementCheckResult> {
    const started = Date.now();
    const call = this.caller(target, started + timeoutMs);
    let tags: string[] = [];
    try {
      tags = readTags(await call('/whoami', 'unknown'));
      // `/api/vhosts/<vhost>` é só para administradores; listar uma exchange do vhost vale para qualquer usuário
      // com acesso a ele, e responde 404 quando o vhost não existe ou o usuário não tem permissão.
      const vhostCheck = `/exchanges/${encodeURIComponent(target.vhost)}?page=1&page_size=1&columns=name`;
      const [overview] = await Promise.all([call('/overview', 'unknown'), call(vhostCheck, 'vhostNotFound')]);
      const version = isRecord(overview) && typeof overview.rabbitmq_version === 'string' ? overview.rabbitmq_version : null;
      const missingMonitoring = !tags.includes('monitoring') && !tags.includes('administrator');
      return { ok: true, failure: null, detail: null, latencyMs: Date.now() - started, version, tags, missingMonitoring };
    } catch (error) {
      const { failure, detail } = describe(error);
      return { ok: false, failure, detail, latencyMs: Date.now() - started, version: null, tags, missingMonitoring: false };
    }
  }

  async listVhosts(target: ProbeTarget, timeoutMs: number): Promise<string[]> {
    try {
      const data = await this.caller(target, Date.now() + timeoutMs)('/vhosts?columns=name', 'unknown');
      if (!Array.isArray(data)) return [];
      const names = data.flatMap((v) => (isRecord(v) && typeof v.name === 'string' ? [v.name] : []));
      return [...new Set(names)].sort((a, b) => a.localeCompare(b));
    } catch (error) {
      throw AppError.upstream(msg('connection.vhostsFailed', { reason: msg(`connectionFailure.${describe(error).failure}`) }));
    }
  }

  private caller(target: ProbeTarget, deadline: number): Call {
    const transport = this.transports(target.tls);
    const base = target.managementUrl.replace(/\/+$/, '');
    const authorization = `Basic ${Buffer.from(`${target.username}:${target.password}`).toString('base64')}`;
    return async (path, notFound = 'unknown') => {
      let response: HttpResponse;
      try {
        response = await transport(`${base}/api${path}`, {
          method: 'GET',
          headers: { Authorization: authorization, Accept: 'application/json' },
          // Prazo total do teste: cada chamada usa o que sobrou.
          timeoutMs: Math.max(1, deadline - Date.now()),
        });
      } catch (error) {
        throw networkFailure(error);
      }
      const failure = classifyManagementStatus(response.status, response.statusText);
      if (failure) {
        const kind = response.status === 404 ? notFound : failure;
        throw new ProbeFailure(kind, `HTTP ${response.status} ${response.statusText} (GET /api${path.split('?')[0] ?? ''})`);
      }
      try {
        return response.text ? JSON.parse(response.text) : null;
      } catch {
        throw new ProbeFailure('unknown', `GET /api${path.split('?')[0] ?? ''} did not return JSON (is this the Management API URL?)`);
      }
    };
  }
}

/** Erro de rede (fetch ou node:https) → categoria. O `fetch` guarda o código real em `cause`. */
function networkFailure(error: unknown): ProbeFailure {
  const err = error as { name?: string; code?: string | number; message?: string; cause?: { code?: string | number; message?: string } };
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return new ProbeFailure('timeout', 'The request timed out');
  const code = err?.cause?.code ?? err?.code;
  const message = [err?.message, err?.cause?.message].filter(Boolean).join(': ') || String(error);
  return new ProbeFailure(classifyAmqpError({ ...(code === undefined ? {} : { code }), message }), message);
}

function describe(error: unknown): { failure: ConnectionFailure; detail: string } {
  const failure = error instanceof ProbeFailure ? error : networkFailure(error);
  return { failure: failure.failure, detail: redactCredentials(failure.message) };
}

/** Tags do usuário: texto separado por vírgula (RabbitMQ 3.x) ou lista (4.x). */
function readTags(whoami: unknown): string[] {
  const tags = isRecord(whoami) ? whoami.tags : undefined;
  const list = Array.isArray(tags) ? tags : typeof tags === 'string' ? tags.split(',') : [];
  return list.map((t) => String(t).trim()).filter(Boolean);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
