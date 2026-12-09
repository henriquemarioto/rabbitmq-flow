import { round1 } from '../shared/math';
import type { Binding } from './binding';
import { isSystemExchange, type Exchange } from './exchange';
import type { Policy } from './policy';
import { isUnboundedQueue, type Queue } from './queue';

/** Estado de um nó do cluster (`GET /api/nodes`). Campos ausentes na versão do broker ficam `null`. */
export interface NodeDiagnostics {
  name: string;
  running: boolean;
  memUsed: number | null;
  memLimit: number | null;
  memAlarm: boolean;
  diskFree: number | null;
  diskFreeLimit: number | null;
  diskAlarm: boolean;
  fdUsed: number | null;
  fdTotal: number | null;
  /** Removidos no RabbitMQ 4.x: `null`. */
  socketsUsed: number | null;
  socketsTotal: number | null;
}

export interface ConnectionDiagnostics {
  name: string;
  displayName: string | null;
  /** `running`, `blocked`, `blocking`, `flow`… */
  state: string;
  channels: number;
}

/** Taxas (por segundo) de abertura e fechamento de conexões e canais no cluster. */
export interface ChurnRates {
  connectionsCreated: number;
  connectionsClosed: number;
  channelsCreated: number;
}

/**
 * Dados de saúde lidos da Management API. `null` = o usuário não pode ler (falta a tag `monitoring`)
 * ou a versão do broker não informa.
 */
export interface BrokerDiagnostics {
  version: string;
  nodes: NodeDiagnostics[] | null;
  connections: ConnectionDiagnostics[] | null;
  churn: ChurnRates | null;
}

export const HEALTH_SEVERITIES = ['critical', 'warning', 'info', 'ok'] as const;
export type HealthSeverity = (typeof HEALTH_SEVERITIES)[number];

export const HEALTH_CHECK_IDS = [
  'memAlarm',
  'diskAlarm',
  'fdUsage',
  'socketUsage',
  'blockedConnections',
  'channelLeak',
  'connectionChurn',
  'queuesNoConsumers',
  'unboundedQueues',
  'queuesNoDlx',
  'exchangesNoBindings',
  'classicMirroring',
  'version',
  'permissionsLimited',
] as const;
export type HealthCheckId = (typeof HEALTH_CHECK_IDS)[number];

/** Resultado de uma verificação. Título, explicação e correção são traduzidos pela interface (`health.<id>.*`). */
export interface HealthCheck {
  id: HealthCheckId;
  severity: HealthSeverity;
  /** Recursos afetados (nós, conexões, filas…), no máximo `MAX_HEALTH_SUBJECTS`. */
  subjects: string[];
  /** Quantos recursos foram afetados (antes do corte). */
  total: number;
  /** Valores para os textos (percentual, taxa, versão…). */
  params: Record<string, string | number>;
}

export interface HealthInput {
  diagnostics: BrokerDiagnostics;
  queues: readonly Queue[];
  exchanges: readonly Exchange[];
  bindings: readonly Binding[];
  policies: readonly Policy[];
}

export const MAX_HEALTH_SUBJECTS = 20;

/** Limites das verificações (os mesmos recomendados pela documentação do RabbitMQ para alertas). */
export const HEALTH_THRESHOLDS = {
  usageWarning: 0.8,
  usageCritical: 0.9,
  channelsWarning: 100,
  channelsCritical: 500,
  /** Conexões abertas por segundo no cluster. */
  churnWarning: 10,
} as const;

/** Avalia a saúde do broker e do vhost; as mais graves primeiro. Verificações sem dados (sem permissão) são omitidas. */
export function evaluateHealth(input: HealthInput): HealthCheck[] {
  const { diagnostics } = input;
  const checks: HealthCheck[] = [];
  const add = (id: HealthCheckId, severity: HealthSeverity, subjects: readonly string[] = [], params: HealthCheck['params'] = {}) =>
    checks.push({ id, severity, subjects: subjects.slice(0, MAX_HEALTH_SUBJECTS), total: subjects.length, params });

  const { nodes, connections, churn } = diagnostics;
  if (nodes) {
    const memory = nodes.filter((n) => n.memAlarm).map((n) => n.name);
    add('memAlarm', memory.length ? 'critical' : 'ok', memory);
    const disk = nodes.filter((n) => n.diskAlarm).map((n) => n.name);
    add('diskAlarm', disk.length ? 'critical' : 'ok', disk);
    usageCheck('fdUsage', nodes, (n) => [n.fdUsed, n.fdTotal], add);
    usageCheck('socketUsage', nodes, (n) => [n.socketsUsed, n.socketsTotal], add);
  }

  if (connections) {
    // `blocked`: o broker parou de ler a conexão (alarme ativo); `blocking`: vai parar na próxima publicação.
    const blocked = connections.filter((c) => c.state === 'blocked' || c.state === 'blocking').map(connectionLabel);
    add('blockedConnections', blocked.length ? 'critical' : 'ok', blocked, { count: blocked.length });
    const max = Math.max(0, ...connections.map((c) => c.channels));
    const leaking = connections
      .filter((c) => c.channels > HEALTH_THRESHOLDS.channelsWarning)
      .sort((a, b) => b.channels - a.channels)
      .map((c) => `${connectionLabel(c)} (${c.channels})`);
    const severity = max > HEALTH_THRESHOLDS.channelsCritical ? 'critical' : max > HEALTH_THRESHOLDS.channelsWarning ? 'warning' : 'ok';
    add('channelLeak', severity, leaking, { max });
  }

  if (churn) {
    const rate = round1(churn.connectionsCreated);
    add('connectionChurn', rate > HEALTH_THRESHOLDS.churnWarning ? 'warning' : 'ok', [], { rate });
  }

  queueChecks(input, add);

  const mirrored = input.policies.filter((p) => p.definition['ha-mode'] !== undefined).map((p) => p.name);
  add('classicMirroring', mirrored.length ? 'warning' : 'ok', mirrored, { count: mirrored.length });

  add('version', 'info', [], { version: diagnostics.version || '?' });
  if (!nodes || !connections) add('permissionsLimited', 'info');

  const rank = (s: HealthSeverity) => HEALTH_SEVERITIES.indexOf(s);
  return checks.sort((a, b) => rank(a.severity) - rank(b.severity));
}

type Add = (id: HealthCheckId, severity: HealthSeverity, subjects?: readonly string[], params?: HealthCheck['params']) => void;

/** Uso de file descriptors ou sockets: vale o nó mais carregado. */
function usageCheck(id: HealthCheckId, nodes: readonly NodeDiagnostics[], read: (n: NodeDiagnostics) => [number | null, number | null], add: Add): void {
  const usage = nodes.flatMap((n) => {
    const [used, total] = read(n);
    return used !== null && total !== null && total > 0 ? [{ name: n.name, ratio: used / total }] : [];
  });
  if (!usage.length) return;
  const max = Math.max(...usage.map((u) => u.ratio));
  const severity = max > HEALTH_THRESHOLDS.usageCritical ? 'critical' : max > HEALTH_THRESHOLDS.usageWarning ? 'warning' : 'ok';
  const over = usage.filter((u) => u.ratio > HEALTH_THRESHOLDS.usageWarning).map((u) => u.name);
  add(id, severity, over, { percent: Math.round(max * 100) });
}

function queueChecks({ queues, exchanges, bindings }: HealthInput, add: Add): void {
  // Filas exclusivas são temporárias (morrem com a conexão): não entram nas recomendações.
  const durableQueues = queues.filter((q) => !q.exclusive);
  const names = (list: readonly Queue[]) => list.map((q) => q.name);

  const stuck = durableQueues.filter((q) => q.messages > 0 && q.consumers === 0);
  add('queuesNoConsumers', stuck.length ? 'warning' : 'ok', names(stuck), { count: stuck.length });

  const unbounded = durableQueues.filter(isUnboundedQueue);
  add('unboundedQueues', unbounded.length ? 'info' : 'ok', names(unbounded), { count: unbounded.length });

  // Filas que já são destino de dead-letter (DLQs) não precisam de DLX própria.
  const dlxExchanges = new Set(queues.flatMap((q) => (q.deadLetterExchange ? [q.deadLetterExchange] : [])));
  const deadLetterTargets = new Set(bindings.filter((b) => b.destinationType === 'queue' && dlxExchanges.has(b.source)).map((b) => b.destination));
  const noDlx = durableQueues.filter((q) => !q.deadLetterExchange && !deadLetterTargets.has(q.name));
  add('queuesNoDlx', noDlx.length ? 'info' : 'ok', names(noDlx), { count: noDlx.length });

  // Exchange sem bindings descarta tudo o que recebe, a menos que tenha alternate exchange.
  // `bindings` pode incluir os de destino oculto (só formam conjuntos; os nomes listados vêm de `exchanges`).
  const sources = new Set(bindings.map((b) => b.source));
  const unbound = exchanges.filter((e) => !isSystemExchange(e.name) && !sources.has(e.name) && !e.alternateExchange).map((e) => e.name);
  add('exchangesNoBindings', unbound.length ? 'warning' : 'ok', unbound, { count: unbound.length });
}

const connectionLabel = (c: ConnectionDiagnostics): string => c.displayName ?? c.name;
