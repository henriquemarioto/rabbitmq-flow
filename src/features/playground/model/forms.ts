import { DEFAULT_PRODUCER_PAYLOAD, PRODUCER_RATE } from '@/domain/simulation';
import type { Exchange, ExchangeType } from '@/domain/broker';
import type { FieldSpec } from './form-spec';

/** Especificações dos formulários de criação/edição/conexão. */

const exchangeOptions = (exchanges: readonly Exchange[]) => [
  { value: '', label: '— nenhuma —' },
  ...exchanges.map((e) => ({ value: e.name, label: e.name })),
];

export const exchangeForm = (exchanges: readonly Exchange[]): FieldSpec[] => [
  { name: 'name', label: 'Nome', required: true, placeholder: 'ex: pedidos' },
  {
    name: 'type',
    label: 'Tipo',
    type: 'select',
    default: 'direct',
    options: [
      { value: 'direct', label: 'direct — routing key exata' },
      { value: 'fanout', label: 'fanout — broadcast para todas as filas' },
      { value: 'topic', label: 'topic — padrões com * e #' },
      { value: 'headers', label: 'headers — por cabeçalhos' },
    ],
  },
  {
    name: 'alternateExchange',
    label: 'Alternate exchange (opcional)',
    type: 'select',
    options: exchangeOptions(exchanges),
    hint: 'Recebe mensagens que não casaram com nenhum binding.',
  },
  { name: 'durable', label: 'Durable (sobrevive a restart do broker)', type: 'checkbox', default: true },
  { name: 'autoDelete', label: 'Auto-delete (removida quando o último binding sai)', type: 'checkbox' },
  { name: 'internal', label: 'Internal (só recebe de outras exchanges)', type: 'checkbox' },
];

export const queueForm = (exchanges: readonly Exchange[]): FieldSpec[] => [
  { name: 'name', label: 'Nome', required: true, placeholder: 'ex: pedidos.processar' },
  {
    name: 'type',
    label: 'Tipo',
    type: 'select',
    default: 'classic',
    options: [
      { value: 'classic', label: 'classic' },
      { value: 'quorum', label: 'quorum (replicada, sempre durable)' },
    ],
  },
  { name: 'messageTtl', label: 'Message TTL (ms)', type: 'number', min: 0, placeholder: 'sem TTL', hint: 'Mensagens expiram após esse tempo (e vão para a DLX, se houver).' },
  { name: 'maxLength', label: 'Tamanho máximo (mensagens)', type: 'number', min: 0, placeholder: 'ilimitado' },
  {
    name: 'overflow',
    label: 'Quando lotar',
    type: 'select',
    options: [
      { value: '', label: 'drop-head (padrão) — descarta a mais antiga' },
      { value: 'reject-publish', label: 'reject-publish — recusa novas' },
      { value: 'reject-publish-dlx', label: 'reject-publish-dlx — recusa e manda para DLX' },
    ],
    show: (v) => v.maxLength !== '',
  },
  { name: 'maxPriority', label: 'Prioridade máxima (0-255)', type: 'number', min: 0, max: 255, placeholder: 'sem prioridade', show: (v) => v.type === 'classic' },
  { name: 'deliveryLimit', label: 'Delivery limit (requeues antes de dead-letter)', type: 'number', min: 0, placeholder: 'padrão do broker', show: (v) => v.type === 'quorum' },
  { name: 'deadLetterExchange', label: 'Dead letter exchange', type: 'select', options: exchangeOptions(exchanges) },
  { name: 'deadLetterRoutingKey', label: 'Dead letter routing key (opcional)', show: (v) => !!v.deadLetterExchange },
  { name: 'autoDlq', label: 'Criar DLX + DLQ automaticamente (<nome>.dlx / <nome>.dlq)', type: 'checkbox', show: (v) => !v.deadLetterExchange },
  { name: 'singleActiveConsumer', label: 'Single active consumer', type: 'checkbox' },
  { name: 'durable', label: 'Durable', type: 'checkbox', default: true, show: (v) => v.type === 'classic' },
  { name: 'autoDelete', label: 'Auto-delete (removida quando o último consumer sai)', type: 'checkbox', show: (v) => v.type === 'classic' },
];

export const producerForm: FieldSpec[] = [
  { name: 'name', label: 'Nome', required: true, placeholder: 'ex: api-pedidos' },
  { name: 'rate', label: 'Taxa no modo automático (msg/s)', type: 'number', min: PRODUCER_RATE.min, max: PRODUCER_RATE.max, step: 0.1, default: '1' },
  {
    name: 'payload',
    label: 'Payload',
    type: 'textarea',
    default: DEFAULT_PRODUCER_PAYLOAD,
    hint: 'Variáveis: {{n}} contador, {{rand}} 0-999, {{ts}} data, {{uuid}}',
  },
];

export const producerEditForm: FieldSpec[] = [
  ...producerForm,
  { name: 'routingKey', label: 'Routing key', hint: 'Use | para sortear entre várias: pedido.criado|pedido.pago' },
  { name: 'headers', label: 'Headers (chave=valor, um por linha)', type: 'textarea', rows: 3, placeholder: 'formato=pdf' },
  { name: 'priority', label: 'Prioridade', type: 'number', min: 0, max: 255, placeholder: '—' },
  { name: 'expiration', label: 'Expiration por mensagem (ms)', type: 'number', min: 0, placeholder: '—' },
  { name: 'persistent', label: 'Persistente (delivery_mode=2)', type: 'checkbox', default: true },
];

export const consumerForm: FieldSpec[] = [
  { name: 'name', label: 'Nome', required: true, placeholder: 'ex: worker-1' },
  { name: 'prefetch', label: 'Prefetch (QoS)', type: 'number', min: 0, default: '1', hint: 'Máx. de mensagens sem ack em mãos. 0 = ilimitado.' },
  { name: 'processingMs', label: 'Tempo de processamento (ms)', type: 'number', min: 0, default: '500' },
  { name: 'failRate', label: 'Taxa de falha (%)', type: 'number', min: 0, max: 100, default: '0' },
  {
    name: 'failAction',
    label: 'Ao falhar',
    type: 'select',
    default: 'reject',
    options: [
      { value: 'reject', label: 'nack sem requeue → dead-letter' },
      { value: 'requeue', label: 'nack com requeue → volta para a fila' },
    ],
  },
  { name: 'autoAck', label: 'Auto-ack (sem confirmação manual)', type: 'checkbox' },
];

export const routingKeyForm = (type: ExchangeType): FieldSpec[] => [
  {
    name: 'routingKey',
    label: 'Routing key',
    hint: type === 'topic' ? 'Ex: pedido.criado — use | para sortear: pedido.criado|usuario.cadastro' : 'Precisa ser igual à binding key.',
  },
];

export const headersForm = (label = 'Headers (chave=valor, um por linha)'): FieldSpec[] => [{ name: 'headers', label, type: 'textarea', rows: 3 }];

export const headersBindingForm: FieldSpec[] = [
  {
    name: 'match',
    label: 'x-match',
    type: 'select',
    default: 'all',
    options: [
      { value: 'all', label: 'all — todos os headers devem casar' },
      { value: 'any', label: 'any — basta um' },
    ],
  },
  ...headersForm(),
];

export const bindingKeyForm: FieldSpec[] = [{ name: 'routingKey', label: 'Binding key' }];

export const deadLetterForm: FieldSpec[] = [
  { name: 'routingKey', label: 'Dead letter routing key (opcional)', hint: 'Vazio = mantém a routing key original.' },
];

const SAMPLE_PAYLOAD = '{"msg": "olá RabbitMQ"}';

export const publishToQueueForm: FieldSpec[] = [
  { name: 'payload', label: 'Payload', type: 'textarea', default: SAMPLE_PAYLOAD },
  { name: 'priority', label: 'Prioridade', type: 'number', min: 0, max: 255 },
  { name: 'expiration', label: 'Expiration (ms)', type: 'number', min: 0 },
  { name: 'count', label: 'Quantidade', type: 'number', min: 1, max: 1000, default: '1' },
];

export const publishToExchangeForm = (type: ExchangeType): FieldSpec[] => [
  ...(type === 'headers' ? headersForm() : type === 'fanout' ? [] : [{ name: 'routingKey', label: 'Routing key' }]),
  { name: 'payload', label: 'Payload', type: 'textarea', default: SAMPLE_PAYLOAD },
  { name: 'count', label: 'Quantidade', type: 'number', min: 1, max: 1000, default: '1' },
];
