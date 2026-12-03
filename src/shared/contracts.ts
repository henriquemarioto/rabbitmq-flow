/**
 * Contratos (DTOs) trocados entre a API HTTP e o frontend.
 * Apenas tipos: nenhum código de servidor vaza para o bundle do cliente.
 */
import type { AccessSettings, Session } from '@/domain/access';
import type { Message } from '@/i18n';
import type { Binding, BrokerOverview, ClientApp, Exchange, PeekedMessage, Queue } from '@/domain/broker';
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
  vhost: string;
  /** Link para a Management UI do RabbitMQ; `null` esconde o botão. */
  managementUiUrl: string | null;
  /** Limite de filas + exchanges exibidas no canvas. */
  maxResources: number;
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

export interface Health {
  ok: true;
  amqp: boolean;
}

/** Readiness: pronto só com AMQP conectado e Management API respondendo. */
export interface Readiness {
  ready: boolean;
  amqp: boolean;
  management: boolean;
}

export interface ApiErrorBody {
  error: string;
  details?: unknown;
}

export type { AccessSettings, AppEvent, Binding, BrokerOverview, Exchange, PeekedMessage, Queue };
