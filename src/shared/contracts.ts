/**
 * Contratos (DTOs) trocados entre a API HTTP e o frontend.
 * Apenas tipos: nenhum código de servidor vaza para o bundle do cliente.
 */
import type { AccessSettings, Session } from '@/domain/access';
import type { Message } from '@/i18n';
import type {
  Binding,
  BrokerOverview,
  ClientApp,
  Definitions,
  DrainEstimate,
  Exchange,
  HealthCheck,
  PeekedMessage,
  Queue,
  QueueSample,
  RoutingResult,
  TopologyDiff,
} from '@/domain/broker';
import type {
  ActiveConnectionInfo,
  AmqpScheme,
  CheckResult,
  ConnectionSettings,
  ConnectionSource,
  ConnectionTestResult,
  Environment,
  ManagementCheckResult,
} from '@/domain/connections';
import type { AppEvent } from '@/domain/events/app-event';
import type { Layout } from '@/domain/layout';
import type { Consumer, Producer } from '@/domain/simulation';

export type ProducerView = Producer & { running: boolean };
export type ConsumerView = Consumer & { active: boolean };

export interface Topology {
  exchanges: Exchange[];
  queues: Queue[];
  bindings: Binding[];
  producers: ProducerView[];
  consumers: ConsumerView[];
  /** Aplicações reais conectadas ao vhost (só leitura). */
  clients: ClientApp[];
  layout: Layout;
  connected: boolean;
  /** Recursos criados por este app (os demais são externos e protegidos por padrão). */
  managed: { exchanges: string[]; queues: string[] };
  /** Recursos que casaram com o filtro mas ficaram fora por causa do limite do canvas. */
  hidden: { exchanges: number; queues: number };
  settings: DashboardSettings;
  /** Quem está vendo (o leitor não pode alterar nada). */
  session: Session;
}

/** Configuração do servidor relevante para a UI (sem segredos). */
export interface DashboardSettings {
  access: AccessSettings;
  /** Conexão ativa (nome e ambiente; nunca endereço nem credenciais). */
  connection: ActiveConnectionInfo;
  vhost: string;
  /** Link para a Management UI do RabbitMQ; `null` esconde o botão. */
  managementUiUrl: string | null;
  /** Limite de filas + exchanges exibidas no canvas. */
  maxResources: number;
}

/** Resultado do testador de roteamento (`GET /api/routing`). */
export interface RoutingTestResult extends RoutingResult {
  /** Filas que receberiam a mensagem mas estão fora de `VISIBLE_RESOURCES` (nomes não revelados). */
  hidden: number;
}

/** Histórico recente de uma fila (`GET /api/queues/:name/history`). */
export interface QueueHistoryView {
  samples: QueueSample[];
  drain: DrainEstimate;
  /** Intervalo entre amostras no servidor. */
  intervalMs: number;
}

/** Painel de saúde (`GET /api/diagnostics`). */
export interface HealthReport {
  /** ISO 8601. */
  generatedAt: string;
  version: string;
  /** As mais graves primeiro. */
  checks: HealthCheck[];
  /** `false` = o usuário da conexão não pode ler nós ou conexões (falta a tag `monitoring`). */
  permissions: { nodes: boolean; connections: boolean };
}

/** Diff de ambientes (`GET /api/diff`): esquerda = conexão ativa, direita = a escolhida. */
export interface TopologyDiffView {
  left: { id: string; name: string; vhost: string };
  right: { id: string; name: string; vhost: string };
  diff: TopologyDiff;
}

export interface EventsPage {
  events: AppEvent[];
  last: number;
}

export interface ScenarioSummary {
  key: string;
  title: Message;
  description: Message;
}

/** Avisos de configuração exibidos sem autenticação (nunca nomes, hosts nem segredos). */
export type HealthWarning = 'vaultKeyGenerated';

/** Liveness (público): o processo responde. */
export interface Health {
  ok: true;
  /** Conexão AMQP da conexão ativa aberta. */
  amqp: boolean;
  /** Existe uma conexão ativa. */
  connected: boolean;
  warnings: HealthWarning[];
}

/**
 * Readiness: com uma conexão ativa, pronto só com AMQP conectado e Management API respondendo.
 * Sem conexão ativa, o processo está pronto (para escolher uma conexão).
 */
export interface Readiness {
  ready: boolean;
  amqp: boolean;
  management: boolean;
  connection: boolean;
}

// ------------------------------------------------------------------ conexões

/**
 * Endereço e usuário de uma conexão (só para administradores). Senhas e o PEM da CA
 * nunca saem do servidor: só `tls.hasCa`.
 */
export interface ConnectionEndpoint {
  scheme: AmqpScheme;
  host: string;
  port: number;
  username: string;
  managementUrl: string;
  tls: { hasCa: boolean; skipVerify: boolean };
}

/**
 * Conexão como a tela inicial a vê. O leitor recebe `endpoint: null`: ele não ativa nem
 * gerencia conexões, então não precisa saber onde ficam os outros brokers nem com que usuário.
 */
export interface ConnectionSummary {
  id: string;
  /** Nome dado pelo usuário (não traduzido). */
  name: string;
  source: ConnectionSource;
  /** Pode ser editada e apagada pela interface (conexões do cofre, com gerenciamento liberado). */
  editable: boolean;
  environment: Environment;
  /** Endereço, usuário e TLS; `null` para o leitor. */
  endpoint: ConnectionEndpoint | null;
  vhost: string;
  settings: ConnectionSettings;
  /** Proteção efetiva ao ativar (o READ_ONLY do servidor vence a configuração da conexão). */
  effective: { readOnly: boolean; readOnlySource: 'global' | 'connection' | null };
  hasPassword: boolean;
  /** ISO 8601; `null` = nunca usada. */
  lastUsedAt: string | null;
  /** Último vhost aberto nesta conexão (a tela inicial reabre nele); `null` = o configurado. */
  lastVhost: string | null;
  active: boolean;
}

export interface ConnectionsPage {
  /** A do `.env` primeiro; depois as salvas, das usadas mais recentemente. */
  connections: ConnectionSummary[];
  activeId: string | null;
  activeVhost: string | null;
  vault: { state: 'ok' | 'empty' | 'locked'; keySource: 'env' | 'file' };
  /** ALLOW_CONNECTION_MANAGEMENT: criar, editar, apagar e testar conexões. */
  managementAllowed: boolean;
  /** Quem está vendo (o leitor não ativa nem gerencia conexões). */
  session: Session;
}

export interface VhostList {
  vhosts: string[];
}

/** Códigos de erro que a interface trata de forma específica. */
export type ApiErrorCode = 'NO_CONNECTION' | 'CONNECTION_CHANGED';

export interface ApiErrorBody {
  error: string;
  details?: unknown;
  code?: ApiErrorCode;
}

export type { CheckResult, ConnectionTestResult, ManagementCheckResult };
export type { AccessSettings, ActiveConnectionInfo, AppEvent, Binding, BrokerOverview, Definitions, Exchange, HealthCheck, PeekedMessage, Queue, TopologyDiff };
