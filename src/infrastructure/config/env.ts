import path from 'node:path';
import { z } from 'zod';
import { parsePatternList } from '@/domain/access';
import {
  defaultManagementUrl,
  defaultSettings,
  ENV_CONNECTION_ID,
  parseAmqpUrl,
  type ConnectionProfile,
  type ConnectionSecret,
  type GlobalAccess,
} from '@/domain/connections';
import { format } from '@/i18n';
import { decodeKeyText } from '../connections/vault-key';

const boolean = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (v === undefined || v.trim() === '') return fallback;
      const normalized = v.trim().toLowerCase();
      if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
      if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
      ctx.addIssue({ code: 'custom', message: `invalid boolean value: "${v}"` });
      return z.NEVER;
    });

const optional = z
  .string()
  .optional()
  .transform((v) => (v?.trim() ? v.trim() : undefined));

const schema = z.object({
  // Sem padrão: sem RABBITMQ_URL não há conexão do `.env` e o app abre na tela de conexões.
  RABBITMQ_URL: optional,
  RABBITMQ_VHOST: optional,
  RABBITMQ_MGMT_URL: optional.pipe(z.url().optional()),
  RABBITMQ_USER: optional,
  RABBITMQ_PASS: optional,
  RABBITMQ_HEARTBEAT: z.coerce.number().int().min(0).max(600).default(30),
  RABBITMQ_CONNECTION_NAME: z.string().trim().min(1).default('rabbitmq-flow'),
  RABBITMQ_MGMT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(10_000),
  RABBITMQ_MGMT_CACHE_MS: z.coerce.number().int().min(0).max(60_000).default(1000),
  VISIBLE_RESOURCES: optional,
  MAX_CANVAS_RESOURCES: z.coerce.number().int().min(10).max(5000).default(300),
  MANAGEMENT_UI_URL: optional.pipe(z.url().optional()),
  READ_ONLY: boolean(false),
  ALLOW_UNMANAGED_WRITES: boolean(false),
  PROTECTED_RESOURCES: optional,
  AUTH_USERNAME: optional,
  AUTH_PASSWORD: optional,
  AUTH_VIEWER_USERNAME: optional,
  AUTH_VIEWER_PASSWORD: optional,
  AUDIT_LOG_FILE: optional,
  DATA_DIR: z.string().default('data'),
  CONNECTIONS_ENCRYPTION_KEY: optional,
  ALLOW_CONNECTION_MANAGEMENT: boolean(true),
});

interface Credentials {
  username: string;
  password: string;
}

/** Conexão definida pelo `.env` (RABBITMQ_URL e afins): só leitura na interface. */
export interface EnvConnection {
  profile: ConnectionProfile;
  secret: ConnectionSecret;
}

export interface AppConfig {
  /** Conexão do `.env`; `null` quando não configurada. */
  envConnection: EnvConnection | null;
  /** Proteções do servidor, que valem para todas as conexões (ver `effectiveAccess`). */
  globalAccess: GlobalAccess;
  /** Padrões de toda conexão AMQP: heartbeat (a URL do `.env` pode sobrescrever) e nome da conexão no broker. */
  amqpDefaults: { heartbeat: number; connectionName: string };
  /** Tempo limite e cache (0 = sem cache) das chamadas à Management API. */
  managementDefaults: { timeoutMs: number; cacheMs: number };
  /** Link exibido no topo do dashboard para a conexão do `.env`; `null` esconde o botão. */
  managementUiUrl: string | null;
  /** Recorte do que o dashboard exibe. */
  view: { visible: string[]; maxResources: number };
  /** Credenciais por perfil; `null` = sem autenticação (todos são admin). */
  auth: { admin: Credentials; viewer: Credentials | null } | null;
  /** Arquivo extra para a auditoria (JSON Lines); o stdout sempre recebe. */
  auditLogFile: string | null;
  dataDir: string;
  /** Chave do cofre de conexões (CONNECTIONS_ENCRYPTION_KEY); `null` = gerar/ler `DATA_DIR/connections.key`. */
  vaultKey: Buffer | null;
  /** Permite criar, editar, apagar e testar conexões (ALLOW_CONNECTION_MANAGEMENT). */
  allowConnectionManagement: boolean;
  /** Avisos de configuração para o log de inicialização (sem segredos). */
  warnings: string[];
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(`Invalid configuration: ${message}`);
    this.name = 'ConfigError';
  }
}

/** Lê e valida a configuração. */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  const parsed = result.data;

  const globalAccess: GlobalAccess = {
    readOnly: parsed.READ_ONLY,
    allowUnmanagedWrites: parsed.ALLOW_UNMANAGED_WRITES,
    protectedPatterns: parsePatternList(parsed.PROTECTED_RESOURCES),
  };
  const auth = resolveAuth(parsed);

  const warnings: string[] = [];
  const orphans = ENV_CONNECTION_VARIABLES.filter((name) => parsed[name] !== undefined);
  if (!parsed.RABBITMQ_URL && orphans.length) warnings.push(`${orphans.join(', ')} ignored: RABBITMQ_URL is not set`);

  return {
    envConnection: parsed.RABBITMQ_URL ? resolveEnvConnection(parsed.RABBITMQ_URL, parsed, globalAccess) : null,
    globalAccess,
    amqpDefaults: { heartbeat: parsed.RABBITMQ_HEARTBEAT, connectionName: parsed.RABBITMQ_CONNECTION_NAME },
    managementDefaults: { timeoutMs: parsed.RABBITMQ_MGMT_TIMEOUT_MS, cacheMs: parsed.RABBITMQ_MGMT_CACHE_MS },
    managementUiUrl: parsed.MANAGEMENT_UI_URL ?? null,
    view: { visible: parsePatternList(parsed.VISIBLE_RESOURCES), maxResources: parsed.MAX_CANVAS_RESOURCES },
    auth,
    auditLogFile: parsed.AUDIT_LOG_FILE ? path.resolve(parsed.AUDIT_LOG_FILE) : null,
    dataDir: path.resolve(parsed.DATA_DIR),
    vaultKey: parseVaultKey(parsed.CONNECTIONS_ENCRYPTION_KEY),
    allowConnectionManagement: parsed.ALLOW_CONNECTION_MANAGEMENT,
    warnings,
  };
}

/** Variáveis que só fazem sentido junto com RABBITMQ_URL. */
const ENV_CONNECTION_VARIABLES = ['RABBITMQ_VHOST', 'RABBITMQ_MGMT_URL', 'RABBITMQ_USER', 'RABBITMQ_PASS', 'MANAGEMENT_UI_URL'] as const;

/**
 * Conexão do `.env`. A URL AMQP é a fonte da verdade para host, credenciais e vhost;
 * a Management API herda esses valores, a menos que sejam sobrescritos (RABBITMQ_MGMT_URL, RABBITMQ_USER/PASS).
 */
function resolveEnvConnection(rabbitmqUrl: string, parsed: z.output<typeof schema>, globalAccess: GlobalAccess): EnvConnection {
  const amqp = parseAmqpUrl(rabbitmqUrl);
  if (!amqp.ok) throw new ConfigError(`RABBITMQ_URL: ${format('en', amqp.error)}`);
  const { scheme, host, port, heartbeat, params } = amqp.value;
  const vhost = resolveVhost(amqp.value.vhost, parsed.RABBITMQ_VHOST);
  // Sem credenciais na URL, o padrão do RabbitMQ (guest/guest).
  const username = amqp.value.username || 'guest';
  const password = amqp.value.password || 'guest';
  const managementUrl = (parsed.RABBITMQ_MGMT_URL ?? defaultManagementUrl(scheme, host)).replace(/\/+$/, '');

  return {
    profile: {
      id: ENV_CONNECTION_ID,
      name: 'Environment (.env)',
      environment: 'dev',
      source: 'env',
      createdAt: new Date(0).toISOString(),
      scheme,
      host,
      port,
      vhost,
      username,
      managementUrl,
      tls: { caPem: null, skipVerify: false },
      ...(heartbeat === null ? {} : { heartbeat }),
      ...(Object.keys(params).length ? { urlParams: params } : {}),
      settings: defaultSettings('dev', { ...globalAccess, protectedPatterns: [...globalAccess.protectedPatterns] }),
    },
    secret: {
      password,
      managementUser: parsed.RABBITMQ_USER ?? username,
      managementPassword: parsed.RABBITMQ_PASS ?? password,
    },
  };
}

function resolveVhost(urlVhost: string, explicit: string | undefined): string {
  // Sem caminho na URL (ou `/`), vale o RABBITMQ_VHOST.
  const fromPath = urlVhost !== '/' ? urlVhost : undefined;
  if (fromPath !== undefined && explicit !== undefined && fromPath !== explicit) {
    throw new ConfigError(`the RABBITMQ_URL vhost ("${fromPath}") differs from RABBITMQ_VHOST ("${explicit}"). Use only one of them.`);
  }
  return explicit ?? fromPath ?? '/';
}

function pair(username: string | undefined, password: string | undefined, prefix: string): Credentials | null {
  if (!username && !password) return null;
  if (!username || !password) throw new ConfigError(`set ${prefix}USERNAME and ${prefix}PASSWORD together`);
  return { username, password };
}

function resolveAuth(parsed: z.output<typeof schema>): AppConfig['auth'] {
  const admin = pair(parsed.AUTH_USERNAME, parsed.AUTH_PASSWORD, 'AUTH_');
  const viewer = pair(parsed.AUTH_VIEWER_USERNAME, parsed.AUTH_VIEWER_PASSWORD, 'AUTH_VIEWER_');
  if (!admin) {
    if (viewer) throw new ConfigError('AUTH_VIEWER_* requires AUTH_USERNAME/AUTH_PASSWORD (without them everyone is admin)');
    return null;
  }
  if (viewer && viewer.username === admin.username) throw new ConfigError('AUTH_VIEWER_USERNAME must differ from AUTH_USERNAME');
  return { admin, viewer };
}

/** A chave nunca entra na mensagem de erro (nem em parte). */
function parseVaultKey(value: string | undefined): Buffer | null {
  if (value === undefined) return null;
  const key = decodeKeyText(value);
  if (!key) throw new ConfigError('CONNECTIONS_ENCRYPTION_KEY must be 32 bytes, hex or base64 (e.g. openssl rand -base64 32)');
  return key;
}
