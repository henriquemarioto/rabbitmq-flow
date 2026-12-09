/**
 * Conexões salvas com brokers RabbitMQ. Regras puras, compartilhadas por servidor e cliente.
 * Segredos (senhas) ficam em `ConnectionSecret`, separados do perfil que pode ir para a interface.
 */

export const ENVIRONMENTS = ['dev', 'staging', 'prod'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const AMQP_SCHEMES = ['amqp', 'amqps'] as const;
export type AmqpScheme = (typeof AMQP_SCHEMES)[number];

/** Id reservado da conexão vinda do `.env` (só leitura na interface). */
export const ENV_CONNECTION_ID = 'env';

/**
 * Ids aceitos: o id vira nome de diretório em `DATA_DIR/state/<id>/`,
 * então só caracteres seguros (impede path traversal).
 */
export const CONNECTION_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const isValidConnectionId = (id: string): boolean => CONNECTION_ID_PATTERN.test(id);

export const CONNECTION_SOURCES = ['vault', 'env'] as const;
export type ConnectionSource = (typeof CONNECTION_SOURCES)[number];

export interface ConnectionTls {
  /** Certificado(s) de CA em PEM para validar o servidor; `null` usa as CAs do sistema. */
  caPem: string | null;
  /** Aceita qualquer certificado (inseguro: só para ambientes de teste). */
  skipVerify: boolean;
}

export interface ConnectionEndpoint {
  scheme: AmqpScheme;
  host: string;
  port: number;
  vhost: string;
  username: string;
  /** Base da Management HTTP API (sem barra final). */
  managementUrl: string;
  tls: ConnectionTls;
  /** Heartbeat AMQP vindo da URL (só a conexão do `.env`); ausente usa o padrão do servidor. */
  heartbeat?: number;
  /** Outros parâmetros da URL do `.env` (`frame_max`, `channel_max`, `locale`…), repassados ao amqplib. */
  urlParams?: Record<string, string>;
}

/** Proteções por conexão (somadas às globais do `.env`; ver `effectiveAccess`). */
export interface ConnectionSettings {
  readOnly: boolean;
  allowUnmanagedWrites: boolean;
  protectedPatterns: string[];
}

export interface ConnectionProfile extends ConnectionEndpoint {
  id: string;
  name: string;
  environment: Environment;
  settings: ConnectionSettings;
  source: ConnectionSource;
  /** ISO 8601. */
  createdAt: string;
}

/**
 * Segredos da conexão. As credenciais separadas da Management API só existem na conexão do `.env`
 * (RABBITMQ_USER/RABBITMQ_PASS); conexões salvas usam o mesmo usuário e senha nos dois protocolos.
 */
export interface ConnectionSecret {
  password: string;
  managementUser?: string;
  managementPassword?: string;
}

/**
 * Proteções iniciais de uma conexão nova: herdam os padrões do servidor,
 * e conexões de produção começam em modo leitura (o usuário pode desligar).
 */
export function defaultSettings(environment: Environment, envDefaults: ConnectionSettings): ConnectionSettings {
  return {
    readOnly: envDefaults.readOnly || environment === 'prod',
    allowUnmanagedWrites: envDefaults.allowUnmanagedWrites,
    protectedPatterns: [...envDefaults.protectedPatterns],
  };
}

/** Cores do selo de ambiente (nomes de `BadgeColor` da interface). */
export const ENVIRONMENT_COLOR = { dev: 'green', staging: 'yellow', prod: 'red' } as const satisfies Record<Environment, string>;

/** Conexão ativa como a interface a vê (sem endereço nem segredos). */
export interface ActiveConnectionInfo {
  id: string;
  /** Nome dado pelo usuário (não traduzido). */
  name: string;
  environment: Environment;
  source: ConnectionSource;
  readOnlySource: 'global' | 'connection' | null;
  /**
   * Identificador aleatório desta ativação. Editar a conexão ativa recria a sessão com o mesmo id e vhost;
   * só o epoch distingue a sessão nova, e escritas de abas que ainda veem a anterior são recusadas.
   */
  epoch: string;
}
