import { msg, type Message } from '@/i18n';
import type { AmqpScheme, ConnectionEndpoint } from './connection';

export interface ParsedAmqpUrl {
  scheme: AmqpScheme;
  host: string;
  port: number;
  vhost: string;
  /** Vazio quando a URL não traz usuário. */
  username: string;
  /** Vazio quando a URL não traz senha. */
  password: string;
  /** `?heartbeat=` da URL, se houver. */
  heartbeat: number | null;
  /** Demais parâmetros da query (`frame_max`, `channel_max`, `locale`…), repassados ao amqplib. */
  params: Record<string, string>;
}

export type ParseResult = { ok: true; value: ParsedAmqpUrl } | { ok: false; error: Message };

export const DEFAULT_AMQP_PORT: Record<AmqpScheme, number> = { amqp: 5672, amqps: 5671 };

const decode = (value: string): string => decodeURIComponent(value);

/**
 * Lê uma URL AMQP (`amqp[s]://user:pass@host:port/vhost?heartbeat=N`).
 * Vhost vazio ou `%2F` é o `/`; credenciais e vhost são decodificados (`%40` → `@`).
 */
export function parseAmqpUrl(text: string): ParseResult {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return { ok: false, error: msg('connectionUrl.invalid') };
  }
  const scheme = url.protocol.replace(/:$/, '');
  if (scheme !== 'amqp' && scheme !== 'amqps') return { ok: false, error: msg('connectionUrl.scheme') };
  if (!url.hostname) return { ok: false, error: msg('connectionUrl.noHost') };

  try {
    const path = url.pathname.startsWith('/') ? url.pathname.slice(1) : url.pathname;
    const heartbeatParam = url.searchParams.get('heartbeat');
    const heartbeat = heartbeatParam !== null && /^\d+$/.test(heartbeatParam) ? Number(heartbeatParam) : null;
    const params = Object.fromEntries([...url.searchParams].filter(([key]) => key !== 'heartbeat'));
    return {
      ok: true,
      value: {
        scheme,
        host: url.hostname,
        port: url.port ? Number(url.port) : DEFAULT_AMQP_PORT[scheme],
        vhost: path ? decode(path) : '/',
        username: decode(url.username),
        password: decode(url.password),
        heartbeat,
        params,
      },
    };
  } catch {
    // `%` malformado nas credenciais ou no vhost.
    return { ok: false, error: msg('connectionUrl.invalid') };
  }
}

/** Management API no mesmo host: 15672 (http) ou 15671 (https), como no RabbitMQ padrão. */
export function defaultManagementUrl(scheme: AmqpScheme, host: string): string {
  return scheme === 'amqps' ? `https://${host}:15671` : `http://${host}:15672`;
}

/**
 * URL completa para o amqplib, com o vhost sempre explícito e heartbeat definido.
 * Os demais parâmetros da URL do `.env` (`frame_max`, `channel_max`, `locale`…) são mantidos.
 */
export function buildAmqpUrl(
  endpoint: Pick<ConnectionEndpoint, 'scheme' | 'host' | 'port' | 'vhost' | 'urlParams'>,
  username: string,
  password: string,
  heartbeat: number,
): string {
  const credentials = `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`;
  const query = new URLSearchParams({ heartbeat: String(heartbeat) });
  for (const [key, value] of Object.entries(endpoint.urlParams ?? {})) if (key !== 'heartbeat') query.append(key, value);
  return `${endpoint.scheme}://${credentials}${endpoint.host}:${endpoint.port}/${encodeURIComponent(endpoint.vhost)}?${query.toString()}`;
}

/**
 * Esconde senhas de URLs dentro de um texto (mensagens de erro, stack traces, logs).
 * Na dúvida, esconde a mais: o trecho até o último `@` antes de um espaço ou aspas.
 */
export function redactCredentials(text: string): string {
  return text.replace(/\b(amqps?|https?):\/\/([^:/\s@"'<>]*):[^\s"'<>]*@/gi, '$1://$2:***@');
}
