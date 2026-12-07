import { isProtectedName } from '@/domain/access';
import {
  findImportConflicts,
  isExportableQueue,
  SNAPSHOT_FORMAT,
  SNAPSHOT_VERSION,
  stringifyArguments,
  toQueueSpec,
  type ExchangeSpec,
  type ImportConflict,
  type ImportResult,
  type TopologySnapshot,
} from '@/domain/broker';
import { nodeId, type Position } from '@/domain/layout';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';
import type { AccessGuard } from '../access/access-guard';
import type { BindingService } from '../broker/binding-service';
import type { ExchangeService } from '../broker/exchange-service';
import type { QueueService } from '../broker/queue-service';
import type { LayoutService } from '../layout/layout-service';
import type { BrokerAdmin } from '../ports';
import type { ConsumerService } from '../simulation/consumer-service';
import type { ProducerService } from '../simulation/producer-service';
import type { GetTopology, TopologyQuery } from './get-topology';

export interface TopologyTransferDeps {
  topology: GetTopology;
  admin: BrokerAdmin;
  guard: AccessGuard;
  exchanges: ExchangeService;
  queues: QueueService;
  bindings: BindingService;
  producers: ProducerService;
  consumers: ConsumerService;
  layout: LayoutService;
  vhost: string;
  now(): Date;
}

/** Conflitos listados na mensagem de erro (o resto é resumido em "+N"). */
const CONFLICTS_SHOWN = 10;

/** Exporta a topologia visível como definição versionada e importa definições (só criando recursos novos). */
export class TopologyTransfer {
  constructor(private readonly deps: TopologyTransferDeps) {}

  async export(query: Pick<TopologyQuery, 'search' | 'managedOnly'>): Promise<TopologySnapshot> {
    const view = await this.deps.topology.execute({ ...query, includeClients: false, unlimited: true });
    const queues = view.queues.filter(isExportableQueue);
    const queueNames = new Set(queues.map((q) => q.name));
    const exchangeNames = new Set(view.exchanges.map((e) => e.name));
    const position = (kind: Parameters<typeof nodeId>[0], key: string): Position | undefined => view.layout[nodeId(kind, key)];
    const byName = <T extends { name: string }>(items: T[], kind: 'producer' | 'consumer', idOf: (item: T) => string) =>
      Object.fromEntries(items.flatMap((item) => (position(kind, idOf(item)) ? [[item.name, position(kind, idOf(item))!]] : [])));

    return {
      format: SNAPSHOT_FORMAT,
      version: SNAPSHOT_VERSION,
      exportedAt: this.deps.now().toISOString(),
      vhost: this.deps.vhost,
      exchanges: view.exchanges.map(({ name, type, durable, autoDelete, internal, alternateExchange }): ExchangeSpec => ({
        name,
        type,
        durable,
        autoDelete,
        internal,
        alternateExchange,
      })),
      queues: queues.map(toQueueSpec),
      bindings: view.bindings
        .filter((b) => (b.destinationType === 'queue' ? queueNames : exchangeNames).has(b.destination))
        .map(({ source, destination, destinationType, routingKey, arguments: args }) => ({
          source,
          destination,
          destinationType,
          routingKey,
          // O formato do snapshot guarda argumentos como texto (é o que a importação aceita).
          arguments: stringifyArguments(args),
        })),
      producers: view.producers.map(({ name, target, routingKey, payload, headers, persistent, priority, expiration, rate }) => ({
        name,
        target,
        routingKey,
        payload,
        headers,
        persistent,
        priority,
        expiration,
        rate,
      })),
      consumers: view.consumers.map(({ name, queue, prefetch, processingMs, autoAck, failRate, failAction }) => ({
        name,
        queue,
        prefetch,
        processingMs,
        autoAck,
        failRate,
        failAction,
      })),
      layout: {
        exchanges: Object.fromEntries(view.exchanges.flatMap((e) => (position('exchange', e.name) ? [[e.name, position('exchange', e.name)!]] : []))),
        queues: Object.fromEntries(queues.flatMap((q) => (position('queue', q.name) ? [[q.name, position('queue', q.name)!]] : []))),
        producers: byName(view.producers, 'producer', (p) => p.id),
        consumers: byName(view.consumers, 'consumer', (c) => c.id),
      },
    };
  }

  /**
   * Valida tudo antes de criar qualquer coisa: se houver conflito, nada é criado.
   * Producers e consumers importados ficam parados (o usuário decide quando iniciar).
   */
  async import(snapshot: TopologySnapshot): Promise<ImportResult> {
    const { admin, guard } = this.deps;
    guard.assertWritable();
    const [exchanges, queues] = await Promise.all([admin.listExchanges({ includeSystem: true }), admin.listQueues()]);
    const conflicts = findImportConflicts(snapshot, {
      existing: { exchanges: new Set(exchanges.map((e) => e.name)), queues: new Set(queues.map((q) => q.name)) },
      isProtected: (name) => isProtectedName(guard.settings, name),
      canModify: (kind, name) => {
        try {
          guard.assertCanModify(kind, name);
          return true;
        } catch {
          return false;
        }
      },
    });
    if (conflicts.length) throw AppError.precondition(msg('import.conflicts', { count: conflicts.length, list: describe(conflicts) }));

    const { layout } = this.deps;
    for (const spec of snapshot.exchanges) {
      await this.deps.exchanges.create(spec);
      const at = snapshot.layout.exchanges[spec.name];
      if (at) layout.place('exchange', spec.name, at);
    }
    for (const spec of snapshot.queues) {
      await this.deps.queues.create(spec);
      const at = snapshot.layout.queues[spec.name];
      if (at) layout.place('queue', spec.name, at);
    }
    for (const spec of snapshot.bindings) await this.deps.bindings.create(spec);
    for (const settings of snapshot.producers) {
      const producer = this.deps.producers.create(settings);
      const at = snapshot.layout.producers[settings.name];
      if (at) layout.place('producer', producer.id, at);
    }
    for (const settings of snapshot.consumers) {
      const consumer = this.deps.consumers.create(settings);
      const at = snapshot.layout.consumers[settings.name];
      if (at) layout.place('consumer', consumer.id, at);
    }
    return {
      exchanges: snapshot.exchanges.length,
      queues: snapshot.queues.length,
      bindings: snapshot.bindings.length,
      producers: snapshot.producers.length,
      consumers: snapshot.consumers.length,
    };
  }
}

function describe(conflicts: readonly ImportConflict[]): string {
  const shown = conflicts.slice(0, CONFLICTS_SHOWN).map((c) => `${c.resource} (${c.reason})`);
  const rest = conflicts.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} +${rest}` : shown.join(', ');
}
