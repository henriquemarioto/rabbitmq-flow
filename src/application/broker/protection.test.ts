import { describe, expect, it } from 'vitest';
import type { AccessSettings } from '@/domain/access';
import { effectiveAccess } from '@/domain/connections';
import { isAppError } from '@/domain/shared/errors';
import { FakeBrokerAdmin } from '@/test/fake-broker-admin';
import { fakeBus, MemoryEventLog } from '@/test/fakes';
import { InMemoryManagedRegistry } from '@/test/in-memory-repository';
import { AccessGuard } from '../access/access-guard';
import { MessagePublisher } from '../simulation/message-publisher';
import { BindingService } from './binding-service';
import { BrokerReset } from './broker-reset';
import { ExchangeService } from './exchange-service';
import { defaultQueueSpec, QueueService } from './queue-service';

function setup(settings: Partial<AccessSettings> = {}, initial: ConstructorParameters<typeof FakeBrokerAdmin>[0] = {}) {
  const admin = new FakeBrokerAdmin(initial);
  const registry = new InMemoryManagedRegistry();
  let now = 1;
  const guard = new AccessGuard(
    { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [], ...settings },
    registry,
    admin,
    { now: () => new Date(now++) },
  );
  const events = new MemoryEventLog();
  const exchanges = new ExchangeService(admin, guard, events);
  const bindings = new BindingService(admin, guard, events);
  const queues = new QueueService(admin, guard, exchanges, bindings, events);
  const bus = fakeBus();
  const publisher = new MessagePublisher(bus, guard, events);
  return { admin, registry, guard, exchanges, bindings, queues, publisher, bus, reset: new BrokerReset(admin, guard) };
}

async function errorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return isAppError(error) ? error.code : 'UNKNOWN';
  }
  return undefined;
}

describe('proteções do broker', () => {
  it('registra filas criadas e permite apagá-las com confirmação do nome', async () => {
    const { queues, registry, admin } = setup();
    await queues.create(defaultQueueSpec('demo'));
    expect(registry.isManaged('queue', 'demo')).toBe(true);

    expect(await errorCode(queues.delete('demo', null))).toBe('PRECONDITION');
    expect(await errorCode(queues.delete('demo', 'outra'))).toBe('PRECONDITION');
    await queues.delete('demo', 'demo');
    expect(admin.deleted).toEqual(['queue:demo']);
    expect(registry.isManaged('queue', 'demo')).toBe(false);
  });

  it('republicar (publicar uma cópia) numa exchange externa é negado e nada sai', async () => {
    const { publisher, bus } = setup({}, { exchange: ['events'] });
    const message = { exchange: 'events', routingKey: 'k', payload: '{}', headers: { 'x-flow-republished': 'true' }, persistent: true, priority: null, expiration: null };
    expect(await errorCode(publisher.publishMany(message, 'manual', 1))).toBe('FORBIDDEN');
    expect(bus.published).toEqual([]);
  });

  it('não toca recursos externos por padrão', async () => {
    const { queues, exchanges, publisher, admin, bindings } = setup({}, { queue: ['orders'], exchange: ['events'] });
    expect(await errorCode(queues.delete('orders', 'orders'))).toBe('FORBIDDEN');
    expect(await errorCode(queues.purge('orders', 'orders'))).toBe('FORBIDDEN');
    expect(await errorCode(exchanges.delete('events', 'events'))).toBe('FORBIDDEN');
    expect(await errorCode(queues.peek('orders', 5))).toBe('FORBIDDEN');
    expect(await errorCode(publisher.publish({ exchange: '', routingKey: 'orders', payload: '', headers: {}, persistent: true, priority: null, expiration: null }, 't'))).toBe('FORBIDDEN');
    expect(await errorCode(bindings.create({ source: 'events', destination: 'orders', destinationType: 'queue', routingKey: '', arguments: {} }))).toBe('FORBIDDEN');
    expect(admin.deleted).toEqual([]);
    expect(admin.purged).toEqual([]);
  });

  it('não "adota" um recurso externo ao declarar com o mesmo nome', async () => {
    const { queues, registry } = setup({}, { queue: ['orders'] });
    expect(await errorCode(queues.create(defaultQueueSpec('orders')))).toBe('FORBIDDEN');
    expect(registry.isManaged('queue', 'orders')).toBe(false);
  });

  it('ALLOW_UNMANAGED_WRITES libera externos, mas mantém a confirmação e não os registra', async () => {
    const { queues, registry, admin } = setup({ allowUnmanagedWrites: true }, { queue: ['orders'] });
    await queues.create(defaultQueueSpec('orders'));
    expect(registry.isManaged('queue', 'orders')).toBe(false);
    expect(await errorCode(queues.purge('orders', null))).toBe('PRECONDITION');
    await queues.purge('orders', 'orders');
    expect(admin.purged).toEqual(['orders']);
  });

  it('PROTECTED_RESOURCES vence tudo', async () => {
    const { queues } = setup({ allowUnmanagedWrites: true, protectedPatterns: ['pay*'] }, { queue: ['payments'] });
    expect(await errorCode(queues.delete('payments', 'payments'))).toBe('FORBIDDEN');
    expect(await errorCode(queues.create(defaultQueueSpec('payouts')))).toBe('FORBIDDEN');
  });

  it('READ_ONLY bloqueia criação e reset', async () => {
    const { queues, reset } = setup({ readOnly: true });
    expect(await errorCode(queues.create(defaultQueueSpec('demo')))).toBe('FORBIDDEN');
    expect(await errorCode(reset.execute())).toBe('FORBIDDEN');
  });

  it('reset apaga apenas o que o app criou', async () => {
    const { queues, exchanges, reset, admin, registry } = setup({}, { queue: ['orders'], exchange: ['events'] });
    await exchanges.create({ name: 'demo.x', type: 'fanout', durable: true, autoDelete: false, internal: false, alternateExchange: null });
    await queues.create(defaultQueueSpec('demo.q'));
    await queues.createDeadLetterQueue('demo.q');

    await reset.execute();
    expect(admin.existing.queue).toEqual(new Set(['orders']));
    expect(admin.existing.exchange).toEqual(new Set(['events']));
    expect(admin.policies.size).toBe(0);
    expect(registry.list('queue')).toEqual([]);
  });

  it('não substitui uma policy existente ao configurar DLX', async () => {
    const { queues, exchanges, admin } = setup();
    await queues.create(defaultQueueSpec('demo'));
    await exchanges.create({ name: 'dlx', type: 'fanout', durable: true, autoDelete: false, internal: false, alternateExchange: null });
    admin.policies.set('demo', 'ha-all');
    expect(await errorCode(queues.setDeadLetter('demo', { exchange: 'dlx', routingKey: null }))).toBe('PRECONDITION');
  });

  it('não desvia dead letters para uma exchange externa', async () => {
    const { queues } = setup({}, { exchange: ['prod.events'] });
    expect(await errorCode(queues.create(defaultQueueSpec('demo', { deadLetter: { exchange: 'prod.events', routingKey: null } })))).toBe('FORBIDDEN');
  });

  it('prune esquece recursos que sumiram, mas não criações recentes', () => {
    const { guard, registry } = setup();
    registry.add('queue', 'old', 1);
    registry.add('queue', 'fresh', 10);
    guard.prune('queue', new Set(), 5);
    expect(registry.list('queue')).toEqual(['fresh']);
  });
});

describe('modo leitura por conexão', () => {
  const noGlobal = { readOnly: false, allowUnmanagedWrites: false, protectedPatterns: [] };
  const writable = { readOnly: false, allowUnmanagedWrites: true, protectedPatterns: [] };

  // Cada operação de escrita do broker; todas devem ser barradas antes de tocar no broker.
  const operations = {
    'criar fila': (s: ReturnType<typeof setup>) => s.queues.create(defaultQueueSpec('demo')),
    'apagar fila': (s: ReturnType<typeof setup>) => s.queues.delete('orders', 'orders'),
    'esvaziar fila': (s: ReturnType<typeof setup>) => s.queues.purge('orders', 'orders'),
    'criar exchange': (s: ReturnType<typeof setup>) =>
      s.exchanges.create({ name: 'demo.x', type: 'fanout', durable: true, autoDelete: false, internal: false, alternateExchange: null }),
    'apagar exchange': (s: ReturnType<typeof setup>) => s.exchanges.delete('events', 'events'),
    'criar binding': (s: ReturnType<typeof setup>) =>
      s.bindings.create({ source: 'events', destination: 'orders', destinationType: 'queue', routingKey: '', arguments: {} }),
    publicar: (s: ReturnType<typeof setup>) =>
      s.publisher.publish({ exchange: '', routingKey: 'orders', payload: '', headers: {}, persistent: true, priority: null, expiration: null }, 't'),
    reset: (s: ReturnType<typeof setup>) => s.reset.execute(),
  };

  it.each(Object.entries(operations))('readOnly da conexão bloqueia "%s" como o READ_ONLY global', async (_name, run) => {
    const fromConnection = setup(effectiveAccess(noGlobal, { ...writable, readOnly: true }), { queue: ['orders'], exchange: ['events'] });
    const fromGlobal = setup(effectiveAccess({ ...noGlobal, readOnly: true }, writable), { queue: ['orders'], exchange: ['events'] });
    expect(await errorCode(run(fromConnection))).toBe('FORBIDDEN');
    expect(await errorCode(run(fromGlobal))).toBe('FORBIDDEN');
    for (const { admin, bus } of [fromConnection, fromGlobal]) {
      expect(admin.deleted).toEqual([]);
      expect(admin.purged).toEqual([]);
      expect(bus.published).toEqual([]);
    }
  });

  it('READ_ONLY do servidor vence uma conexão com readOnly:false', async () => {
    const access = effectiveAccess({ ...noGlobal, readOnly: true }, { ...writable, readOnly: false });
    expect(access).toMatchObject({ readOnly: true, readOnlySource: 'global' });
    const { queues } = setup(access);
    expect(await errorCode(queues.create(defaultQueueSpec('demo')))).toBe('FORBIDDEN');
  });
});
