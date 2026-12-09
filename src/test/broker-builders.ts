import type { Binding, Exchange, Policy, Queue } from '@/domain/broker';

/** Construtores de recursos do broker para testes (valores neutros, sobrescreva o que importa). */
export const exchangeOf = (name: string, overrides: Partial<Exchange> = {}): Exchange => ({
  name,
  type: 'direct',
  durable: true,
  autoDelete: false,
  internal: false,
  alternateExchange: null,
  arguments: {},
  rateIn: 0,
  rateOut: 0,
  ...overrides,
});

export const queueOf = (name: string, overrides: Partial<Queue> = {}): Queue => ({
  name,
  type: 'classic',
  state: 'running',
  durable: true,
  autoDelete: false,
  exclusive: false,
  arguments: {},
  policy: null,
  deadLetterExchange: null,
  deadLetterRoutingKey: null,
  messageTtl: null,
  maxLength: null,
  ready: 0,
  unacked: 0,
  messages: 0,
  consumers: 0,
  ratePublish: 0,
  rateDeliver: 0,
  rateAck: 0,
  rateRedeliver: 0,
  ...overrides,
});

export const bindingOf = (source: string, destination: string, overrides: Partial<Binding> = {}): Binding => ({
  source,
  destination,
  destinationType: 'queue',
  routingKey: '',
  arguments: {},
  propertiesKey: '~',
  ...overrides,
});

export const policyOf = (name: string, overrides: Partial<Policy> = {}): Policy => ({
  name,
  pattern: '.*',
  applyTo: 'queues',
  definition: {},
  priority: 0,
  ...overrides,
});
