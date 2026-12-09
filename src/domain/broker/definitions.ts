import type { Binding } from './binding';
import { DEFAULT_EXCHANGE_NAME, exchangeTypeName, isSystemExchange, type Exchange } from './exchange';
import type { Policy } from './policy';
import type { Queue } from './queue';

/**
 * Formato `definitions.json` do RabbitMQ (as seções de topologia de um vhost). Os nomes dos campos
 * seguem os do broker para o arquivo ser importável pela Management UI ou por `rabbitmqctl import_definitions`.
 */
export interface Definitions {
  rabbit_version: string;
  rabbitmq_version: string;
  exchanges: DefinitionExchange[];
  queues: DefinitionQueue[];
  bindings: DefinitionBinding[];
  policies: DefinitionPolicy[];
}

export interface DefinitionExchange {
  name: string;
  vhost: string;
  type: string;
  durable: boolean;
  auto_delete: boolean;
  internal: boolean;
  arguments: Record<string, unknown>;
}

export interface DefinitionQueue {
  name: string;
  vhost: string;
  durable: boolean;
  auto_delete: boolean;
  arguments: Record<string, unknown>;
}

export interface DefinitionBinding {
  source: string;
  vhost: string;
  destination: string;
  destination_type: 'queue' | 'exchange';
  routing_key: string;
  arguments: Record<string, unknown>;
}

export interface DefinitionPolicy {
  vhost: string;
  name: string;
  pattern: string;
  'apply-to': string;
  definition: Record<string, unknown>;
  priority: number;
}

export interface DefinitionsInput {
  version: string;
  vhost: string;
  exchanges: readonly Exchange[];
  queues: readonly Queue[];
  bindings: readonly Binding[];
  policies: readonly Policy[];
}

/** Filas que o broker cria sozinho para conexões (nomes gerados pelo servidor). */
export const isServerNamedQueue = (name: string): boolean => name.startsWith('amq.gen-');

/**
 * Monta as definições de um vhost. Fica de fora o que não faz sentido recriar em outro broker:
 * exchanges do sistema (`amq.*` e a default), filas exclusivas ou com nome gerado (morrem com a conexão)
 * e os bindings implícitos da exchange default. Ordem estável (por nome) para diffs de arquivo legíveis.
 */
export function toDefinitions(input: DefinitionsInput): Definitions {
  const { vhost } = input;
  const queues = input.queues.filter((q) => !q.exclusive && !isServerNamedQueue(q.name));
  const queueNames = new Set(queues.map((q) => q.name));
  const exchanges = input.exchanges.filter((e) => !isSystemExchange(e.name));
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

  return {
    rabbit_version: input.version,
    rabbitmq_version: input.version,
    exchanges: [...exchanges].sort(byName).map((e) => ({
      name: e.name,
      vhost,
      // Tipos de plugin são exportados como estão: o arquivo precisa ser importável no broker.
      type: exchangeTypeName(e),
      durable: e.durable,
      auto_delete: e.autoDelete,
      internal: e.internal,
      arguments: { ...e.arguments },
    })),
    queues: [...queues].sort(byName).map((q) => ({
      name: q.name,
      vhost,
      durable: q.durable,
      auto_delete: q.autoDelete,
      arguments: { ...q.arguments },
    })),
    bindings: input.bindings
      .filter((b) => b.source !== DEFAULT_EXCHANGE_NAME)
      // Binding para fila exclusiva ou ignorada não seria importável (a fila não estaria no arquivo).
      .filter((b) => b.destinationType !== 'queue' || queueNames.has(b.destination))
      .map((b) => ({
        source: b.source,
        vhost,
        destination: b.destination,
        destination_type: b.destinationType,
        routing_key: b.routingKey,
        arguments: { ...b.arguments },
      }))
      .sort((a, b) => bindingKey(a).localeCompare(bindingKey(b))),
    policies: [...input.policies].sort(byName).map((p) => ({
      vhost,
      name: p.name,
      pattern: p.pattern,
      'apply-to': p.applyTo,
      definition: { ...p.definition },
      priority: p.priority,
    })),
  };
}

/**
 * Identidade de um binding: origem, destino, routing key e argumentos (em ordem estável de chaves).
 * Dois bindings iguais nesses campos são o mesmo binding para o broker.
 */
export const bindingKey = (b: Pick<DefinitionBinding, 'source' | 'destination_type' | 'destination' | 'routing_key' | 'arguments'>): string =>
  [b.source, b.destination_type, b.destination, b.routing_key, stableStringify(b.arguments)].join('|');

/** JSON com as chaves dos objetos ordenadas: `{a,b}` e `{b,a}` geram o mesmo texto. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
