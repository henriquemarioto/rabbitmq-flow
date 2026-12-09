import { beforeEach, describe, expect, it } from 'vitest';
import type { Producer } from '@/domain/simulation';
import { fakeBus, fixedRandom, ManualScheduler, MemoryEventLog, sequentialIds, testGuard } from '@/test/fakes';
import { InMemoryRepository } from '@/test/in-memory-repository';
import { MessagePublisher } from './message-publisher';
import { ProducerService } from './producer-service';

describe('ProducerService', () => {
  let bus: ReturnType<typeof fakeBus>;
  let scheduler: ManualScheduler;
  let repository: InMemoryRepository<Producer>;
  let service: ProducerService;

  beforeEach(() => {
    bus = fakeBus();
    scheduler = new ManualScheduler();
    repository = new InMemoryRepository<Producer>();
    const events = new MemoryEventLog();
    const guard = testGuard();
    service = new ProducerService({
      repository,
      publisher: new MessagePublisher(bus, guard, events),
      guard,
      scheduler,
      events,
      ids: sequentialIds(),
      clock: { now: () => new Date(0) },
      random: fixedRandom(0),
    });
  });

  it('publica em rajada e incrementa o contador', async () => {
    const p = service.create({ name: 'loja', target: { type: 'exchange', name: 'eventos' }, routingKey: 'a|b', payload: '{{n}}' });
    await service.publish(p.id, 3);
    expect(bus.published.map((m) => m.payload)).toEqual(['1', '2', '3']);
    expect(bus.published.every((m) => m.exchange === 'eventos' && m.routingKey === 'a' && m.source === 'loja')).toBe(true);
    expect(repository.find(p.id)?.published).toBe(3);
  });

  it('modo contínuo publica a cada tick e pode ser parado', async () => {
    const p = service.create({ name: 'p', target: { type: 'queue', name: 'q' } });
    service.start(p.id);
    expect(service.list()[0]?.running).toBe(true);
    scheduler.tick();
    await Promise.resolve();
    expect(bus.published).toHaveLength(1);
    service.stop(p.id);
    expect(scheduler.pending).toBe(0);
    expect(repository.find(p.id)?.autoStart).toBe(false);
  });

  it('suspendAll para os tickers mas mantém autoStart; resume retoma', () => {
    const p = service.create({ name: 'p', target: { type: 'queue', name: 'q' } });
    service.start(p.id);
    service.suspendAll();
    expect(scheduler.pending).toBe(0);
    expect(service.list()[0]?.running).toBe(false);
    expect(repository.find(p.id)?.autoStart).toBe(true);
    service.resume();
    expect(service.list()[0]?.running).toBe(true);
    expect(scheduler.pending).toBe(1);
  });

  it('não inicia sem destino', () => {
    const p = service.create({ name: 'p' });
    expect(() => service.start(p.id)).toThrow(/Connect/);
  });

  it('desconecta producers quando a fila de destino é removida', () => {
    const p = service.create({ name: 'p', target: { type: 'queue', name: 'q' } });
    service.start(p.id);
    service.onQueueDeleted('q');
    expect(repository.find(p.id)?.target).toBeNull();
    expect(service.list()[0]?.running).toBe(false);
  });
});
