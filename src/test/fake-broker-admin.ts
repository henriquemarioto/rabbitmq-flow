import type { BrokerAdmin } from '@/application/ports';
import type { ResourceKind } from '@/domain/access';
import type { BrokerDiagnostics, Policy, Queue } from '@/domain/broker';

/** BrokerAdmin em memória: registra filas/exchanges existentes e as chamadas destrutivas. */
export class FakeBrokerAdmin implements BrokerAdmin {
  readonly existing: Record<ResourceKind, Set<string>> = { exchange: new Set(), queue: new Set() };
  readonly policies = new Map<string, string>();
  readonly deleted: string[] = [];
  readonly purged: string[] = [];
  /** Policies devolvidas por `listPolicies` (além das de DLX criadas pelo app). */
  readonly policyList: Policy[] = [];
  /** Resposta de `diagnostics`. */
  diag: BrokerDiagnostics = { version: '4.1.0', nodes: [], connections: [], churn: null };

  constructor(initial: Partial<Record<ResourceKind, string[]>> = {}) {
    initial.exchange?.forEach((n) => this.existing.exchange.add(n));
    initial.queue?.forEach((n) => this.existing.queue.add(n));
  }

  async listExchanges() {
    return [...this.existing.exchange].map((name) => ({ name, type: 'direct' as const, durable: true, autoDelete: false, internal: false, alternateExchange: null, arguments: {}, rateIn: 0, rateOut: 0 }));
  }
  async listQueues() {
    return [...this.existing.queue].map((name) => ({ name }) as Queue);
  }
  async listBindings() {
    return [];
  }
  async listClientActivity() {
    return { connections: [], channels: [], consumers: [] };
  }
  async overview() {
    return { version: '4', node: 'n', totals: { messages: 0, ready: 0, unacked: 0 }, publishRate: 0, deliverRate: 0 };
  }
  async listPolicies() {
    return [...this.policyList];
  }
  async diagnostics() {
    return this.diag;
  }
  async exists(kind: ResourceKind, name: string) {
    return this.existing[kind].has(name);
  }
  async queuePolicy(name: string) {
    return this.policies.get(name) ?? null;
  }
  async declareExchange(spec: { name: string }) {
    this.existing.exchange.add(spec.name);
  }
  async deleteExchange(name: string) {
    this.existing.exchange.delete(name);
    this.deleted.push(`exchange:${name}`);
  }
  async declareQueue(spec: { name: string }) {
    this.existing.queue.add(spec.name);
  }
  async deleteQueue(name: string) {
    this.existing.queue.delete(name);
    this.deleted.push(`queue:${name}`);
  }
  async purgeQueue(name: string) {
    this.purged.push(name);
  }
  async peekQueue() {
    return [];
  }
  async setDeadLetter(queue: string) {
    this.policies.set(queue, `demo-dlx.${queue}`);
  }
  async removeDeadLetter(queue: string) {
    this.policies.delete(queue);
  }
  async listDeadLetterQueues() {
    return [...this.policies.entries()].filter(([, p]) => p.startsWith('demo-dlx.')).map(([q]) => q);
  }
  async bind() {}
  async unbind() {}
}
