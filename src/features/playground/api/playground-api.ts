import type { ImportResult, MoveResult } from '@/domain/broker';
import type { Layout } from '@/domain/layout';
import type {
  BindingInput,
  BindingRefInput,
  ConsumerCreateInput,
  ConsumerPatchInput,
  CreateQueueInput,
  MoveMessagesInput,
  DeadLetterInput,
  DiffQueryInput,
  ExchangeInput,
  ProducerCreateInput,
  ProducerPatchInput,
  PublishToExchangeInput,
  PublishToQueueInput,
  RoutingQueryInput,
} from '@/shared/api/schemas';
import type {
  ConsumerView,
  EventsPage,
  HealthReport,
  PeekedMessage,
  ProducerView,
  QueueHistoryView,
  RoutingTestResult,
  ScenarioSummary,
  Topology,
  TopologyDiffView,
} from '@/shared/contracts';
import { download, request } from '@/shared/api/http-client';

const seg = encodeURIComponent;
type Ok = { ok: true };

/** Cliente tipado da API do playground. */
export const playgroundApi = {
  /** `query` vem de `filterQuery` (busca e escopo). */
  topology: (query = '') => request<Topology>('GET', `/topology${query}`),
  /** URL de download da exportação (o navegador baixa direto, com a mesma autenticação). */
  exportUrl: (query = '') => `/api/topology/export${query}`,
  importTopology: (snapshot: unknown) => request<ImportResult>('POST', '/topology/import', snapshot),
  saveLayout: (positions: Layout) => request<Ok>('PUT', '/layout', positions),
  /** `definitions.json` do vhost (só administradores): baixado com `fetch` para levar o header anti-CSRF. */
  definitions: () => download('/topology/definitions'),

  /** Painel de saúde (só leituras da Management API; só administradores). */
  health: () => request<HealthReport>('GET', '/diagnostics'),
  /** Diff de ambientes com outra conexão salva (só administradores). */
  diff: ({ with: other, vhost }: DiffQueryInput) =>
    request<TopologyDiffView>('GET', `/diff?${new URLSearchParams({ with: other, ...(vhost ? { vhost } : {}) })}`),

  /** Simula o roteamento (só leitura: nada é publicado). Os headers vão como JSON na query. */
  routing: {
    test: ({ exchange = '', routingKey = '', headers = '{}' }: RoutingQueryInput) =>
      request<RoutingTestResult>('GET', `/routing?${new URLSearchParams({ exchange, routingKey, headers })}`),
  },

  events: {
    after: (id: number) => request<EventsPage>('GET', `/events?after=${id}`),
    clear: () => request<Ok>('DELETE', '/events'),
  },

  scenarios: {
    list: () => request<ScenarioSummary[]>('GET', '/scenarios'),
    load: (key: string) => request<Ok>('POST', `/scenarios/${seg(key)}`),
    reset: () => request<Ok>('POST', '/reset'),
  },

  exchanges: {
    create: (input: ExchangeInput) => request<Ok>('POST', '/exchanges', input),
    /** `confirm` precisa repetir o nome (exigido pelo servidor). */
    delete: (name: string, confirm: string) => request<Ok>('DELETE', `/exchanges/${seg(name)}?confirm=${seg(confirm)}`),
    publish: (name: string, input: PublishToExchangeInput) => request<Ok>('POST', `/exchanges/${seg(name)}/publish`, input),
  },

  queues: {
    create: (input: CreateQueueInput) => request<Ok>('POST', '/queues', input),
    delete: (name: string, confirm: string) => request<Ok>('DELETE', `/queues/${seg(name)}?confirm=${seg(confirm)}`),
    purge: (name: string, confirm: string) => request<Ok>('POST', `/queues/${seg(name)}/purge?confirm=${seg(confirm)}`),
    move: (name: string, confirm: string, input: MoveMessagesInput) =>
      request<MoveResult>('POST', `/queues/${seg(name)}/move?confirm=${seg(confirm)}`, input),
    history: (name: string) => request<QueueHistoryView>('GET', `/queues/${seg(name)}/history`),
    peek: (name: string, count = 10) => request<PeekedMessage[]>('GET', `/queues/${seg(name)}/messages?count=${count}`),
    publish: (name: string, input: PublishToQueueInput) => request<Ok>('POST', `/queues/${seg(name)}/publish`, input),
    setDeadLetter: (name: string, input: DeadLetterInput) => request<Ok>('PUT', `/queues/${seg(name)}/dead-letter`, input),
    removeDeadLetter: (name: string) => request<Ok>('DELETE', `/queues/${seg(name)}/dead-letter`),
    createDeadLetterQueue: (name: string) => request<{ exchange: string; queue: string }>('POST', `/queues/${seg(name)}/dlq`),
  },

  bindings: {
    create: (input: BindingInput) => request<Ok>('POST', '/bindings', input),
    delete: (ref: BindingRefInput) => request<Ok>('DELETE', '/bindings', ref),
  },

  producers: {
    create: (input: ProducerCreateInput) => request<ProducerView>('POST', '/producers', input),
    update: (id: string, patch: ProducerPatchInput) => request<ProducerView>('PATCH', `/producers/${seg(id)}`, patch),
    delete: (id: string) => request<Ok>('DELETE', `/producers/${seg(id)}`),
    publish: (id: string, count: number) => request<Ok>('POST', `/producers/${seg(id)}/publish`, { count }),
    start: (id: string) => request<Ok>('POST', `/producers/${seg(id)}/start`),
    stop: (id: string) => request<Ok>('POST', `/producers/${seg(id)}/stop`),
  },

  consumers: {
    create: (input: ConsumerCreateInput) => request<ConsumerView>('POST', '/consumers', input),
    update: (id: string, patch: ConsumerPatchInput) => request<ConsumerView>('PATCH', `/consumers/${seg(id)}`, patch),
    delete: (id: string) => request<Ok>('DELETE', `/consumers/${seg(id)}`),
    start: (id: string) => request<Ok>('POST', `/consumers/${seg(id)}/start`),
    stop: (id: string) => request<Ok>('POST', `/consumers/${seg(id)}/stop`),
    detach: (id: string) => request<Ok>('POST', `/consumers/${seg(id)}/detach`),
  },
} as const;

export type PlaygroundApi = typeof playgroundApi;
