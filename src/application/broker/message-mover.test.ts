import { describe, expect, it } from 'vitest';
import type { AccessSettings } from '@/domain/access';
import type { DeathRecord } from '@/domain/broker';
import { isAppError } from '@/domain/shared/errors';
import { FakeBrokerAdmin } from '@/test/fake-broker-admin';
import { fakeBus, MemoryEventLog } from '@/test/fakes';
import { InMemoryManagedRegistry } from '@/test/in-memory-repository';
import { AccessGuard } from '../access/access-guard';
import type { MoveOptions } from '../ports';
import { MessageMover } from './message-mover';

/** Fila de origem simulada: cada mensagem tem seu x-death; o bus aplica `destination` como o real faria. */
function setup(messages: DeathRecord[][], settings: Partial<AccessSettings> = {}, managed: string[] = ['orders.dlq', 'orders', 'replay']) {
  const admin = new FakeBrokerAdmin({ queue: ['orders.dlq', 'orders', 'replay', 'legacy', 'audit'] });
  const registry = new InMemoryManagedRegistry();
  managed.forEach((name) => registry.add('queue', name, 0));
  const guard = new AccessGuard({ readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [], ...settings }, registry, admin, {
    now: () => new Date(1),
  });
  const calls: Array<{ source: string; max: number; destinations: Array<string | null> }> = [];
  const bus = fakeBus({
    moveMessages: async (source: string, options: MoveOptions) => {
      const destinations = messages.slice(0, options.max).map((deaths) => options.destination({ deaths }));
      calls.push({ source, max: options.max, destinations });
      return { moved: destinations.filter(Boolean).length, skipped: destinations.filter((d) => !d).length, returned: 0 };
    },
  });
  const events = new MemoryEventLog();
  return { mover: new MessageMover(bus, admin, guard, events), calls, events };
}

const died = (queue: string): DeathRecord[] => [{ reason: 'rejected', queue, count: 1 }];

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return isAppError(error) ? error.code : 'UNKNOWN';
  }
  return 'OK';
}

describe('MessageMover', () => {
  it('exige digitar o nome da fila de origem', async () => {
    const { mover, calls } = setup([died('orders')]);
    expect(await codeOf(mover.move('orders.dlq', { type: 'original' }, 10, null))).toBe('PRECONDITION');
    expect(calls).toHaveLength(0);
  });

  it('original: cada mensagem volta à sua fila; destinos protegidos/externos ficam na origem', async () => {
    const { mover, calls, events } = setup([died('orders'), died('legacy'), [], died('orders.dlq')], { protectedPatterns: [] });
    const result = await mover.move('orders.dlq', { type: 'original' }, 10, 'orders.dlq');
    expect(calls[0]!.destinations).toEqual(['orders', null, null, null]); // legacy é externa (só leitura)
    expect(result).toEqual({ moved: 1, skipped: 3, returned: 0 });
    expect(events.events.at(-1)?.message.key).toBe('event.messagesMoved');
  });

  it('fila escolhida: valida destino antes de mexer em qualquer mensagem', async () => {
    const { mover, calls } = setup([died('orders')]);
    expect(await codeOf(mover.move('orders.dlq', { type: 'queue', queue: 'orders.dlq' }, 10, 'orders.dlq'))).toBe('VALIDATION');
    expect(await codeOf(mover.move('orders.dlq', { type: 'queue', queue: 'legacy' }, 10, 'orders.dlq'))).toBe('FORBIDDEN');
    expect(await codeOf(mover.move('orders.dlq', { type: 'queue', queue: 'missing' }, 10, 'orders.dlq'))).toBe('FORBIDDEN');
    expect(calls).toHaveLength(0);
    await mover.move('orders.dlq', { type: 'queue', queue: 'replay' }, 10, 'orders.dlq');
    expect(calls[0]!.destinations).toEqual(['replay']);
  });

  it('origem externa é protegida; com ALLOW_UNMANAGED_WRITES pode, e destino inexistente vira 404', async () => {
    expect(await codeOf(setup([], {}, []).mover.move('audit', { type: 'original' }, 10, 'audit'))).toBe('FORBIDDEN');
    const { mover } = setup([], { allowUnmanagedWrites: true }, []);
    expect(await codeOf(mover.move('audit', { type: 'original' }, 10, 'audit'))).toBe('OK');
    expect(await codeOf(mover.move('audit', { type: 'queue', queue: 'missing' }, 10, 'audit'))).toBe('NOT_FOUND');
    expect(await codeOf(mover.move('ghost', { type: 'original' }, 10, 'ghost'))).toBe('NOT_FOUND');
  });

  it('limita a quantidade por chamada', async () => {
    const { mover, calls } = setup([]);
    await mover.move('orders.dlq', { type: 'original' }, 999_999, 'orders.dlq');
    await mover.move('orders.dlq', { type: 'original' }, 0, 'orders.dlq');
    expect(calls.map((c) => c.max)).toEqual([10_000, 1]);
  });
});
