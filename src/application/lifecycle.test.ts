import { describe, expect, it } from 'vitest';
import { AppError } from '@/domain/shared/errors';
import type { Consumer, Producer } from '@/domain/simulation';
import { msg } from '@/i18n';
import { fakeBus, fixedRandom, ManualScheduler, MemoryEventLog, sequentialIds, testGuard } from '@/test/fakes';
import { InMemoryRepository } from '@/test/in-memory-repository';
import { ApplicationLifecycle } from './lifecycle';
import { ConsumerService } from './simulation/consumer-service';
import { MessagePublisher } from './simulation/message-publisher';
import { ProducerService } from './simulation/producer-service';

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ApplicationLifecycle', () => {
  it('descartar a sessão com bus.consume pendente preserva running/autoStart e não retoma producers', async () => {
    let rejectConsume: (error: unknown) => void = () => undefined;
    let subscribed = 0;
    const bus = fakeBus({
      consume: () => {
        subscribed++;
        return new Promise((_resolve, reject) => (rejectConsume = reject));
      },
    });
    const guard = testGuard();
    const events = new MemoryEventLog();
    const scheduler = new ManualScheduler();
    const consumerRepo = new InMemoryRepository<Consumer>();
    const producerRepo = new InMemoryRepository<Producer>();
    const consumers = new ConsumerService({ repository: consumerRepo, bus, guard, scheduler, events, ids: sequentialIds(), random: fixedRandom(0.9) });
    const producers = new ProducerService({
      repository: producerRepo,
      publisher: new MessagePublisher(bus, guard, events),
      guard,
      scheduler,
      events,
      ids: sequentialIds(),
      clock: { now: () => new Date(0) },
      random: fixedRandom(0),
    });
    const c = consumers.create({ name: 'w', queue: 'q' });
    consumerRepo.save({ ...c, running: true });
    const p = producers.create({ name: 'p', target: { type: 'queue', name: 'q' } });
    producerRepo.save({ ...p, autoStart: true });

    const lifecycle = new ApplicationLifecycle({ bus, guard, events, producers, consumers });
    const boot = lifecycle.start();
    await flushMicrotasks();
    expect(subscribed).toBe(1);

    // Descarte da sessão: mesma ordem de `session.dispose()`.
    lifecycle.stop();
    producers.suspendAll();
    await consumers.suspendAll();
    rejectConsume(AppError.precondition(msg('connection.closed')));
    await boot;

    expect(consumerRepo.find(c.id)?.running).toBe(true);
    expect(producers.list()[0]?.running).toBe(false);
    expect(producerRepo.find(p.id)?.autoStart).toBe(true);
    expect(scheduler.pending).toBe(0);
    expect(events.events.some((e) => e.type === 'error')).toBe(false);
  });

  it('inscrição que abre depois do descarte é fechada sem marcar o consumer como ativo', async () => {
    let resolveConsume: (sub: { isOpen: boolean; close: () => Promise<void> }) => void = () => undefined;
    let closed = 0;
    const bus = fakeBus({ consume: () => new Promise((resolve) => (resolveConsume = resolve)) });
    const repository = new InMemoryRepository<Consumer>();
    const consumers = new ConsumerService({
      repository,
      bus,
      guard: testGuard(),
      scheduler: new ManualScheduler(),
      events: new MemoryEventLog(),
      ids: sequentialIds(),
      random: fixedRandom(0.9),
    });
    const c = consumers.create({ name: 'w', queue: 'q' });
    const starting = consumers.start(c.id);
    await flushMicrotasks();
    await consumers.suspendAll();
    resolveConsume({ isOpen: true, close: async () => void closed++ });
    await starting;
    expect(closed).toBe(1);
    expect(consumers.list()[0]?.active).toBe(false);
    expect(repository.find(c.id)?.running).toBe(false);
  });
});
