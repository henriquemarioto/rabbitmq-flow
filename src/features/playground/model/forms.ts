import { MOVE_LIMIT, type Exchange, type ExchangeType } from '@/domain/broker';
import { DEFAULT_PRODUCER_PAYLOAD, PRODUCER_RATE } from '@/domain/simulation';
import { msg, raw } from '@/i18n';
import type { FieldSpec } from './form-spec';

/** Especificações dos formulários de criação/edição/conexão (textos são chaves de tradução). */

const exchangeOptions = (exchanges: readonly Exchange[]) => [
  { value: '', label: msg('form.none') },
  ...exchanges.map((e) => ({ value: e.name, label: raw(e.name) })),
];

export const exchangeForm = (exchanges: readonly Exchange[]): FieldSpec[] => [
  { name: 'name', label: 'form.name', required: true, placeholder: 'form.exchange.namePlaceholder' },
  {
    name: 'type',
    label: 'form.type',
    type: 'select',
    default: 'direct',
    options: [
      { value: 'direct', label: msg('form.exchange.direct') },
      { value: 'fanout', label: msg('form.exchange.fanout') },
      { value: 'topic', label: msg('form.exchange.topic') },
      { value: 'headers', label: msg('form.exchange.headers') },
    ],
  },
  {
    name: 'alternateExchange',
    label: 'form.exchange.alternate',
    type: 'select',
    options: exchangeOptions(exchanges),
    hint: 'form.exchange.alternateHint',
  },
  { name: 'durable', label: 'form.exchange.durable', type: 'checkbox', default: true },
  { name: 'autoDelete', label: 'form.exchange.autoDelete', type: 'checkbox' },
  { name: 'internal', label: 'form.exchange.internal', type: 'checkbox' },
];

export const queueForm = (exchanges: readonly Exchange[]): FieldSpec[] => [
  { name: 'name', label: 'form.name', required: true, placeholder: 'form.queue.namePlaceholder' },
  {
    name: 'type',
    label: 'form.type',
    type: 'select',
    default: 'classic',
    options: [
      { value: 'classic', label: raw('classic') },
      { value: 'quorum', label: msg('form.queue.quorum') },
    ],
  },
  { name: 'messageTtl', label: 'form.queue.ttl', type: 'number', min: 0, placeholder: 'form.queue.ttlPlaceholder', hint: 'form.queue.ttlHint' },
  { name: 'maxLength', label: 'form.queue.maxLength', type: 'number', min: 0, placeholder: 'form.queue.maxLengthPlaceholder' },
  {
    name: 'overflow',
    label: 'form.queue.overflow',
    type: 'select',
    options: [
      { value: '', label: msg('form.queue.overflowDropHead') },
      { value: 'reject-publish', label: msg('form.queue.overflowReject') },
      { value: 'reject-publish-dlx', label: msg('form.queue.overflowRejectDlx') },
    ],
    show: (v) => v.maxLength !== '',
  },
  { name: 'maxPriority', label: 'form.queue.maxPriority', type: 'number', min: 0, max: 255, placeholder: 'form.queue.maxPriorityPlaceholder', show: (v) => v.type === 'classic' },
  { name: 'deliveryLimit', label: 'form.queue.deliveryLimit', type: 'number', min: 0, placeholder: 'form.queue.deliveryLimitPlaceholder', show: (v) => v.type === 'quorum' },
  { name: 'deadLetterExchange', label: 'form.queue.deadLetterExchange', type: 'select', options: exchangeOptions(exchanges) },
  { name: 'deadLetterRoutingKey', label: 'form.queue.deadLetterRoutingKey', show: (v) => !!v.deadLetterExchange },
  { name: 'autoDlq', label: 'form.queue.autoDlq', type: 'checkbox', show: (v) => !v.deadLetterExchange },
  { name: 'singleActiveConsumer', label: 'form.queue.singleActiveConsumer', type: 'checkbox' },
  { name: 'durable', label: 'form.queue.durable', type: 'checkbox', default: true, show: (v) => v.type === 'classic' },
  { name: 'autoDelete', label: 'form.queue.autoDelete', type: 'checkbox', show: (v) => v.type === 'classic' },
];

export const producerForm: FieldSpec[] = [
  { name: 'name', label: 'form.name', required: true, placeholder: 'form.producer.namePlaceholder' },
  { name: 'rate', label: 'form.producer.rate', type: 'number', min: PRODUCER_RATE.min, max: PRODUCER_RATE.max, step: 0.1, default: '1' },
  { name: 'payload', label: 'form.payload', type: 'textarea', default: DEFAULT_PRODUCER_PAYLOAD, hint: 'form.producer.payloadHint' },
];

export const producerEditForm: FieldSpec[] = [
  ...producerForm,
  { name: 'routingKey', label: 'form.routingKey', hint: 'form.producer.routingKeyHint' },
  { name: 'headers', label: 'form.headers', type: 'textarea', rows: 3, placeholder: 'form.producer.headersPlaceholder' },
  { name: 'priority', label: 'form.priority', type: 'number', min: 0, max: 255, placeholder: 'form.dash' },
  { name: 'expiration', label: 'form.producer.expiration', type: 'number', min: 0, placeholder: 'form.dash' },
  { name: 'persistent', label: 'form.producer.persistent', type: 'checkbox', default: true },
];

export const consumerForm: FieldSpec[] = [
  { name: 'name', label: 'form.name', required: true, placeholder: 'form.consumer.namePlaceholder' },
  { name: 'prefetch', label: 'form.consumer.prefetch', type: 'number', min: 0, default: '1', hint: 'form.consumer.prefetchHint' },
  { name: 'processingMs', label: 'form.consumer.processingMs', type: 'number', min: 0, default: '500' },
  { name: 'failRate', label: 'form.consumer.failRate', type: 'number', min: 0, max: 100, default: '0' },
  {
    name: 'failAction',
    label: 'form.consumer.failAction',
    type: 'select',
    default: 'reject',
    options: [
      { value: 'reject', label: msg('form.consumer.failReject') },
      { value: 'requeue', label: msg('form.consumer.failRequeue') },
    ],
  },
  { name: 'autoAck', label: 'form.consumer.autoAck', type: 'checkbox' },
];

export const routingKeyForm = (type: ExchangeType): FieldSpec[] => [
  { name: 'routingKey', label: 'form.routingKey', hint: type === 'topic' ? 'form.connect.topicRoutingKeyHint' : 'form.connect.directRoutingKeyHint' },
];

export const headersForm = (label: FieldSpec['label'] = 'form.headers'): FieldSpec[] => [{ name: 'headers', label, type: 'textarea', rows: 3 }];

export const headersBindingForm: FieldSpec[] = [
  {
    name: 'match',
    label: 'form.binding.match',
    type: 'select',
    default: 'all',
    options: [
      { value: 'all', label: msg('form.binding.matchAll') },
      { value: 'any', label: msg('form.binding.matchAny') },
    ],
  },
  ...headersForm(),
];

export const bindingKeyForm: FieldSpec[] = [{ name: 'routingKey', label: 'form.binding.key' }];

export const deadLetterForm: FieldSpec[] = [{ name: 'routingKey', label: 'form.queue.deadLetterRoutingKey', hint: 'form.deadLetter.routingKeyHint' }];

const SAMPLE_PAYLOAD = '{"msg": "hello RabbitMQ"}';

export const publishToQueueForm: FieldSpec[] = [
  { name: 'payload', label: 'form.payload', type: 'textarea', default: SAMPLE_PAYLOAD },
  { name: 'priority', label: 'form.priority', type: 'number', min: 0, max: 255 },
  { name: 'expiration', label: 'form.expiration', type: 'number', min: 0 },
  { name: 'count', label: 'form.count', type: 'number', min: 1, max: 1000, default: '1' },
];

export const publishToExchangeForm = (type: ExchangeType): FieldSpec[] => [
  ...(type === 'headers' ? headersForm() : type === 'fanout' ? [] : [{ name: 'routingKey', label: 'form.routingKey' } satisfies FieldSpec]),
  { name: 'payload', label: 'form.payload', type: 'textarea', default: SAMPLE_PAYLOAD },
  { name: 'count', label: 'form.count', type: 'number', min: 1, max: 1000, default: '1' },
];

/** Mover mensagens: para a fila de origem (x-death) ou para outra fila. */
export const moveMessagesForm = (queues: readonly string[]): FieldSpec[] => [
  {
    name: 'target',
    label: 'move.mode',
    type: 'select',
    default: 'original',
    options: [
      { value: 'original', label: msg('move.modeOriginal') },
      { value: 'queue', label: msg('move.modeQueue') },
    ],
  },
  {
    name: 'queue',
    label: 'move.queue',
    type: 'select',
    options: queues.map((name) => ({ value: name, label: raw(name) })),
    default: queues[0] ?? '',
    show: (v) => v.target === 'queue',
  },
  { name: 'max', label: 'move.max', type: 'number', min: MOVE_LIMIT.min, max: MOVE_LIMIT.max, default: '100' },
];


/** Republicar uma cópia: destino (exchange ou fila), conteúdo, headers e propriedades editáveis. */
export const republishForm = (exchanges: readonly string[], queues: readonly string[]): FieldSpec[] => [
  {
    name: 'target',
    label: 'browser.republishTarget',
    type: 'select',
    options: [
      { value: 'exchange', label: msg('browser.republishToExchange') },
      { value: 'queue', label: msg('browser.republishToQueue') },
    ],
  },
  {
    name: 'exchange',
    label: 'browser.republishExchange',
    type: 'select',
    options: exchanges.map((name) => ({ value: name, label: raw(name) })),
    show: (v) => v.target === 'exchange',
  },
  { name: 'routingKey', label: 'form.routingKey', show: (v) => v.target === 'exchange' },
  {
    name: 'queue',
    label: 'browser.republishQueue',
    type: 'select',
    options: queues.map((name) => ({ value: name, label: raw(name) })),
    show: (v) => v.target === 'queue',
  },
  { name: 'payload', label: 'form.payload', type: 'textarea', rows: 8 },
  { name: 'headers', label: 'form.headers', type: 'textarea', rows: 4 },
  { name: 'priority', label: 'form.priority', type: 'number', min: 0, max: 255 },
  { name: 'persistent', label: 'browser.persistent', type: 'checkbox' },
];
