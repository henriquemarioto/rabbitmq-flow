import type {
  ActiveTarget,
  AppState,
  AppStateRepository,
  ConnectionProbe,
  ConnectionVault,
  ProbeTarget,
  StoredConnection,
  VaultStatus,
} from '@/application/ports';
import type { ActiveConnections } from '@/application/connections/connection-service';
import type { CheckResult, ManagementCheckResult } from '@/domain/connections';
import { AppError } from '@/domain/shared/errors';
import { msg } from '@/i18n';

/** Cofre em memória (com cópias, como o real). */
export class MemoryVault implements ConnectionVault {
  readonly items = new Map<string, StoredConnection>();
  locked = false;

  status(): VaultStatus {
    if (this.locked) return { state: 'locked', keySource: 'file', reason: 'keyMismatch' };
    return { state: this.items.size ? 'ok' : 'empty', keySource: 'file' };
  }
  list() {
    return this.locked ? [] : [...this.items.values()].map((c) => structuredClone(c));
  }
  find(id: string) {
    const found = this.locked ? undefined : this.items.get(id);
    return found && structuredClone(found);
  }
  save(connection: StoredConnection) {
    if (this.locked) throw AppError.precondition(msg('vault.locked'));
    this.items.set(connection.id, structuredClone(connection));
  }
  delete(id: string) {
    if (this.locked) throw AppError.precondition(msg('vault.locked'));
    this.items.delete(id);
  }
}

export class MemoryAppState implements AppStateRepository {
  state: AppState = { version: 1, active: null, lastUsed: {}, lastVhost: {} };
  forgotten: string[] = [];
  exists() {
    return true;
  }
  get() {
    return structuredClone(this.state);
  }
  setActive(target: ActiveTarget | null) {
    this.state.active = target;
  }
  touch(id: string, iso: string) {
    this.state.lastUsed[id] = iso;
  }
  forget(id: string) {
    this.forgotten.push(id);
    delete this.state.lastUsed[id];
  }
}

const okCheck = (): CheckResult => ({ ok: true, failure: null, detail: null, latencyMs: 3 });

/** Probe que registra os alvos recebidos; os resultados podem ser trocados por teste. */
export class FakeProbe implements ConnectionProbe {
  readonly targets: ProbeTarget[] = [];
  amqp: (target: ProbeTarget) => CheckResult = okCheck;
  management: (target: ProbeTarget) => ManagementCheckResult = () => ({ ...okCheck(), version: '4.1.0', tags: ['monitoring'], missingMonitoring: false });
  vhostNames = ['/', 'orders'];

  async testAmqp(target: ProbeTarget) {
    this.targets.push(target);
    return this.amqp(target);
  }
  async testManagement(target: ProbeTarget) {
    return this.management(target);
  }
  async listVhosts(target: ProbeTarget) {
    this.targets.push(target);
    return this.vhostNames;
  }
}

/** Gerenciador de conexão ativa falso: registra ativações, recargas e desativações. */
export class FakeActive implements ActiveConnections {
  session: { id: string; vhost: string } | null = null;
  readonly calls: string[] = [];

  current() {
    return this.session;
  }
  async activate(id: string, vhost?: string) {
    this.calls.push(`activate ${id}@${vhost ?? '-'}`);
    this.session = { id, vhost: vhost ?? '/' };
    return { connection: { id, name: id, environment: 'dev' as const, source: 'vault' as const, readOnlySource: null, epoch: `epoch-${id}` } };
  }
  async deactivate() {
    this.calls.push('deactivate');
    this.session = null;
  }
  async reloadIfActive(id: string) {
    this.calls.push(`reload ${id}`);
  }
}
