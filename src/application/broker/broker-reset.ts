import { isProtectedName } from '@/domain/access';
import type { AccessGuard } from '../access/access-guard';
import type { BrokerAdmin } from '../ports';

import { isAppError } from '@/domain/shared/errors';

const ignore = () => undefined;

/**
 * Remove apenas o que este app criou: filas e exchanges gerenciadas (exceto as protegidas)
 * e as policies de DLX dessas filas. Recursos externos nunca são tocados.
 */
export class BrokerReset {
  constructor(
    private readonly admin: BrokerAdmin,
    private readonly guard: AccessGuard,
  ) {}

  assertAllowed(): void {
    this.guard.assertWritable();
  }

  async execute(): Promise<{ queues: number; exchanges: number }> {
    this.guard.assertWritable();
    const removable = (names: string[]) => names.filter((name) => !isProtectedName(this.guard.settings, name));
    const queues = removable(this.guard.managed('queue'));
    const exchanges = removable(this.guard.managed('exchange'));

    const [existingQueues, deadLettered] = await Promise.all([this.admin.listQueues(), this.admin.listDeadLetterQueues()]);
    const existing = new Set(existingQueues.map((q) => q.name));
    const ownPolicies = deadLettered.filter((q) => queues.includes(q) || !existing.has(q));

    await Promise.all([
      ...queues.map((name) => this.forgetAfter('queue', name, this.admin.deleteQueue(name))),
      ...exchanges.map((name) => this.forgetAfter('exchange', name, this.admin.deleteExchange(name))),
      ...ownPolicies.map((q) => this.admin.removeDeadLetter(q).catch(ignore)),
    ]);
    return { queues: queues.length, exchanges: exchanges.length };
  }

  /** Esquece o recurso se foi apagado ou se já não existia. */
  private forgetAfter(kind: 'queue' | 'exchange', name: string, deletion: Promise<void>): Promise<void> {
    return deletion.then(
      () => this.guard.forget(kind, name),
      (error: unknown) => (isAppError(error) && error.code === 'NOT_FOUND' ? this.guard.forget(kind, name) : ignore()),
    );
  }
}
