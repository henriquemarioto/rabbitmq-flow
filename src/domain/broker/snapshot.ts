import type { Position } from '../layout';
import type { ConsumerSettings, ProducerSettings } from '../simulation';
import type { BindingSpec } from './binding';
import { isSystemExchange, type ExchangeSpec } from './exchange';
import { DLX_POLICY_PREFIX, QUEUE_OVERFLOW_POLICIES, QUEUE_TYPES, type Queue, type QueueOverflow, type QueueSpec, type QueueType } from './queue';

/**
 * Definição exportável de uma topologia (recursos + simulação + posições no canvas).
 * Versionada: importações recusam versões desconhecidas.
 */
export const SNAPSHOT_FORMAT = 'rabbitmq-flow';
export const SNAPSHOT_VERSION = 1;

export interface TopologySnapshot {
  format: typeof SNAPSHOT_FORMAT;
  version: typeof SNAPSHOT_VERSION;
  exportedAt: string;
  vhost: string;
  exchanges: ExchangeSpec[];
  queues: QueueSpec[];
  bindings: BindingSpec[];
  producers: ProducerSettings[];
  consumers: ConsumerSettings[];
  /** Posições por nome (producers/consumers ganham ids novos ao importar). */
  layout: {
    exchanges: Record<string, Position>;
    queues: Record<string, Position>;
    producers: Record<string, Position>;
    consumers: Record<string, Position>;
  };
}

/** Filas que não fazem sentido exportar: exclusivas (presas a uma conexão) e nomes gerados pelo broker. */
export const isExportableQueue = (queue: Queue): boolean => !queue.exclusive && !queue.name.startsWith('amq.gen-');

const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);
const oneOf = <T extends string>(allowed: readonly T[], value: unknown): T | null => (allowed.includes(value as T) ? (value as T) : null);

/**
 * Reconstrói a especificação de uma fila existente a partir dos seus x-arguments.
 * Configurações vindas de policies de terceiros ficam de fora (pertencem a quem gerencia a policy);
 * a DLX criada por este app via policy própria é preservada.
 */
export function toQueueSpec(queue: Queue): QueueSpec {
  const args = queue.arguments;
  const ownPolicy = queue.policy?.startsWith(DLX_POLICY_PREFIX) ?? false;
  const deadLetterExchange = typeof args['x-dead-letter-exchange'] === 'string' ? args['x-dead-letter-exchange'] : ownPolicy ? queue.deadLetterExchange : null;
  const deadLetterRoutingKey =
    typeof args['x-dead-letter-routing-key'] === 'string' ? args['x-dead-letter-routing-key'] : ownPolicy ? queue.deadLetterRoutingKey : null;
  return {
    name: queue.name,
    type: (oneOf(QUEUE_TYPES, args['x-queue-type']) ?? queue.type) as QueueType,
    durable: queue.durable,
    autoDelete: queue.autoDelete,
    messageTtl: num(args['x-message-ttl']),
    maxLength: num(args['x-max-length']),
    overflow: oneOf(QUEUE_OVERFLOW_POLICIES, args['x-overflow']) as QueueOverflow | null,
    maxPriority: num(args['x-max-priority']),
    deliveryLimit: num(args['x-delivery-limit']),
    singleActiveConsumer: args['x-single-active-consumer'] === true,
    expires: num(args['x-expires']),
    deadLetter: deadLetterExchange ? { exchange: deadLetterExchange, routingKey: deadLetterRoutingKey } : null,
  };
}

/** Quantos itens de cada tipo foram criados. */
export interface ImportResult {
  exchanges: number;
  queues: number;
  bindings: number;
  producers: number;
  consumers: number;
}

export type ImportConflictReason = 'exists' | 'protected' | 'system' | 'duplicate' | 'missing' | 'forbidden';

export interface ImportConflict {
  reason: ImportConflictReason;
  /** `exchange:nome`, `queue:nome`, `binding:a→b`, `producer:nome`... */
  resource: string;
}

export interface ImportContext {
  existing: { exchanges: ReadonlySet<string>; queues: ReadonlySet<string> };
  isProtected(name: string): boolean;
  /** Um recurso que já existe pode ser usado como ponta de binding/DLX/destino? (externos são só leitura por padrão) */
  canModify(kind: 'exchange' | 'queue', name: string): boolean;
}

/**
 * Tudo que impediria a importação de acontecer por inteiro. A importação só cria recursos novos:
 * nomes já existentes (do app ou não) são conflito, para nunca redeclarar nem misturar com o que já está lá.
 */
export function findImportConflicts(snapshot: TopologySnapshot, context: ImportContext): ImportConflict[] {
  const conflicts: ImportConflict[] = [];
  const add = (reason: ImportConflictReason, resource: string) => conflicts.push({ reason, resource });

  const check = (kind: 'exchange' | 'queue', names: string[], existing: ReadonlySet<string>) => {
    const seen = new Set<string>();
    for (const name of names) {
      const ref = `${kind}:${name}`;
      if (seen.has(name)) add('duplicate', ref);
      seen.add(name);
      if (kind === 'exchange' && isSystemExchange(name)) add('system', ref);
      else if (context.isProtected(name)) add('protected', ref);
      else if (existing.has(name)) add('exists', ref);
    }
    return seen;
  };
  const exchanges = check('exchange', snapshot.exchanges.map((e) => e.name), context.existing.exchanges);
  const queues = check('queue', snapshot.queues.map((q) => q.name), context.existing.queues);

  /**
   * Uma referência precisa apontar para algo que existirá (importado agora ou já no broker) e,
   * se já existe, que possa ser alterado — senão o guard recusaria no meio da importação.
   */
  const reference = (kind: 'exchange' | 'queue', name: string, required: boolean): ImportConflictReason | null => {
    const imported = (kind === 'exchange' ? exchanges : queues).has(name);
    if (imported) return null;
    const existing = (kind === 'exchange' ? context.existing.exchanges : context.existing.queues).has(name);
    if (!existing) return required ? 'missing' : null;
    return context.canModify(kind, name) ? null : 'forbidden';
  };
  const firstProblem = (...reasons: Array<ImportConflictReason | null>) => reasons.find((r) => r !== null) ?? null;

  for (const e of snapshot.exchanges) {
    // A alternate exchange não precisa existir antes (é só um argumento), mas uma externa precisa poder receber.
    const reason = e.alternateExchange ? reference('exchange', e.alternateExchange, false) : null;
    if (reason) add(reason, `exchange:${e.name}→${e.alternateExchange}`);
  }
  for (const q of snapshot.queues) {
    const reason = q.deadLetter ? reference('exchange', q.deadLetter.exchange, false) : null;
    if (reason) add(reason, `queue:${q.name}→${q.deadLetter!.exchange}`);
  }
  for (const b of snapshot.bindings) {
    const reason = firstProblem(reference('exchange', b.source, true), reference(b.destinationType, b.destination, true));
    if (reason) add(reason, `binding:${b.source}→${b.destination}`);
  }
  for (const p of snapshot.producers) {
    const reason = p.target ? reference(p.target.type, p.target.name, true) : null;
    if (reason) add(reason, `producer:${p.name}`);
  }
  for (const c of snapshot.consumers) {
    const reason = c.queue ? reference('queue', c.queue, true) : null;
    if (reason) add(reason, `consumer:${c.name}`);
  }
  return conflicts;
}
