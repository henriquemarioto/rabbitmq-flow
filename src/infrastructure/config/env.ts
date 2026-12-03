import path from 'node:path';
import { z } from 'zod';
import { parsePatternList, type AccessSettings } from '@/domain/access';

const boolean = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === '') return fallback;
      const normalized = v.trim().toLowerCase();
      if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
      if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
      ctx.addIssue({ code: 'custom', message: `valor booleano inválido: "${v}"` });
      return z.NEVER;
    });

const optional = z
  .string()
  .optional()
  .transform((v) => (v?.trim() ? v.trim() : undefined));

const schema = z.object({
  RABBITMQ_URL: z.string().trim().default('amqp://guest:guest@localhost:5672'),
  RABBITMQ_VHOST: optional,
  RABBITMQ_MGMT_URL: optional.pipe(z.url().optional()),
  RABBITMQ_USER: optional,
  RABBITMQ_PASS: optional,
  RABBITMQ_HEARTBEAT: z.coerce.number().int().min(0).max(600).default(30),
  RABBITMQ_CONNECTION_NAME: z.string().trim().min(1).default('rabbitmq-playground'),
  RABBITMQ_MGMT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(10_000),
  MANAGEMENT_UI_URL: optional.pipe(z.url().optional()),
  READ_ONLY: boolean(false),
  ALLOW_UNMANAGED_WRITES: boolean(false),
  PROTECTED_RESOURCES: optional,
  AUTH_USERNAME: optional,
  AUTH_PASSWORD: optional,
  DATA_DIR: z.string().default('data'),
});

export interface ManagementConfig {
  url: string;
  user: string;
  password: string;
  vhost: string;
  timeoutMs: number;
}

export interface AppConfig {
  amqp: { url: string; redactedUrl: string; connectionName: string; vhost: string };
  management: ManagementConfig;
  /** Link exibido no topo do dashboard; `null` esconde o botão. */
  managementUiUrl: string | null;
  access: AccessSettings;
  auth: { username: string; password: string } | null;
  dataDir: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(`Configuração inválida: ${message}`);
    this.name = 'ConfigError';
  }
}

/**
 * Lê e valida a configuração. A URL AMQP é a fonte da verdade para host, credenciais e vhost;
 * a Management API herda esses valores, a menos que sejam sobrescritos explicitamente.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  const parsed = result.data;

  let amqpUrl: URL;
  try {
    amqpUrl = new URL(parsed.RABBITMQ_URL);
  } catch {
    throw new ConfigError('RABBITMQ_URL não é uma URL válida');
  }
  const scheme = amqpUrl.protocol.replace(/:$/, '');
  if (scheme !== 'amqp' && scheme !== 'amqps') throw new ConfigError('RABBITMQ_URL deve começar com amqp:// ou amqps://');
  if (!amqpUrl.hostname) throw new ConfigError('RABBITMQ_URL sem host');

  const vhost = resolveVhost(amqpUrl, parsed.RABBITMQ_VHOST);
  const urlUser = decodeURIComponent(amqpUrl.username) || 'guest';
  const urlPass = decodeURIComponent(amqpUrl.password) || 'guest';

  // Normaliza: o vhost sempre explícito na URL e heartbeat definido (load balancers derrubam conexões ociosas).
  amqpUrl.pathname = `/${encodeURIComponent(vhost)}`;
  if (!amqpUrl.searchParams.has('heartbeat')) amqpUrl.searchParams.set('heartbeat', String(parsed.RABBITMQ_HEARTBEAT));

  const tls = scheme === 'amqps';
  const managementUrl = (parsed.RABBITMQ_MGMT_URL ?? `${tls ? 'https' : 'http'}://${amqpUrl.hostname}:${tls ? 15671 : 15672}`).replace(/\/+$/, '');

  const auth = resolveAuth(parsed.AUTH_USERNAME, parsed.AUTH_PASSWORD);

  return {
    amqp: { url: amqpUrl.toString(), redactedUrl: redact(amqpUrl), connectionName: parsed.RABBITMQ_CONNECTION_NAME, vhost },
    management: {
      url: managementUrl,
      user: parsed.RABBITMQ_USER ?? urlUser,
      password: parsed.RABBITMQ_PASS ?? urlPass,
      vhost,
      timeoutMs: parsed.RABBITMQ_MGMT_TIMEOUT_MS,
    },
    managementUiUrl: parsed.MANAGEMENT_UI_URL ?? null,
    access: {
      readOnly: parsed.READ_ONLY,
      allowUnmanagedWrites: parsed.ALLOW_UNMANAGED_WRITES,
      protectedPatterns: parsePatternList(parsed.PROTECTED_RESOURCES),
    },
    auth,
    dataDir: path.resolve(parsed.DATA_DIR),
  };
}

function resolveVhost(url: URL, explicit: string | undefined): string {
  const fromPath = url.pathname && url.pathname !== '/' ? decodeURIComponent(url.pathname.slice(1)) : undefined;
  if (fromPath !== undefined && explicit !== undefined && fromPath !== explicit) {
    throw new ConfigError(`o vhost da RABBITMQ_URL ("${fromPath}") difere de RABBITMQ_VHOST ("${explicit}"). Use apenas um dos dois.`);
  }
  return explicit ?? fromPath ?? '/';
}

function resolveAuth(username: string | undefined, password: string | undefined): AppConfig['auth'] {
  if (!username && !password) return null;
  if (!username || !password) throw new ConfigError('defina AUTH_USERNAME e AUTH_PASSWORD juntos');
  return { username, password };
}

function redact(url: URL): string {
  const copy = new URL(url.toString());
  if (copy.password) copy.password = '***';
  return copy.toString();
}
