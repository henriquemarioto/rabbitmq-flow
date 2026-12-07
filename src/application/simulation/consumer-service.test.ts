import { beforeEach, describe, expect, it } from 'vitest';
import type { Delivery, SubscriptionHandlers } from '@/application/ports';
import type { Consumer } from '@/domain/simulation';
import { fakeBus, fixedRandom, ManualScheduler, MemoryEventLog, sequentialIds, testGuard } from '@/test/fakes';
import { InMemoryRepository } from '@/test/in-memory-repository';
import { ConsumerService } from './consumer-service';

function delivery(): Delivery & { acks: number; nacks: boolean[] } {
  const d = {
    acks: 0,
    nacks: [] as boolean[],
    payload: '{}',
    exchange: '',
    routingKey: 'q',
    redelivered: false,
    headers: {},
    deaths: [],
    ack: () => void d.acks++,
    nack: (requeue: boolean) => void d.nacks.push(requeue),
  };
  return d;
}

describe('ConsumerService', () => {
  let handlers: SubscriptionHandlers | null;
  let closed: number;
  let subscribed: number;
  let scheduler: ManualScheduler;
  let repository: InMemoryRepository<Consumer>;
  let events: MemoryEventLog;
  const build = (random: number) =>
    new ConsumerService({
      repository,
      bus: fakeBus({
        consume: async (_queue, _options, h) => {
          handlers = h;
          subscribed++;
          return { isOpen: true, close: async () => void closed++ };
        },
      }),
      guard: testGuard(),
      scheduler,
      events,
      ids: sequentialIds(),
      random: fixedRandom(random),
    });

  beforeEach(() => {
    handlers = null;
    closed = 0;
    subscribed = 0;
    scheduler = new ManualScheduler();
    repository = new InMemoryRepository<Consumer>();
    events = new MemoryEventLog();
  });

  it('faz ack após o tempo de processamento e conta inflight', async () => {
    const service = build(0.9);
    const c = service.create({ name: 'w', queue: 'q', failRate: 10 });
    await service.start(c.id);
    const d = delivery();
    handlers?.onMessage(d);
    expect(service.inflightByQueue()).toEqual({ q: 1 });
    scheduler.tick();
    expect(d.acks).toBe(1);
    expect(service.inflightByQueue()).toEqual({ q: 0 });
    expect(repository.find(c.id)?.stats).toMatchObject({ received: 1, acked: 1 });
  });

  it('rejeita (dead-letter) quando a falha é sorteada', async () => {
    const service = build(0.05);
    const c = service.create({ name: 'w', queue: 'q', failRate: 10, failAction: 'reject' });
    await service.start(c.id);
    const d = delivery();
    handlers?.onMessage(d);
    scheduler.tick();
    expect(d.nacks).toEqual([false]);
    expect(events.events.some((e) => e.type === 'rejected')).toBe(true);
  });

  it('cancelamento pelo broker para o consumer', async () => {
    const service = build(0.9);
    const c = service.create({ name: 'w', queue: 'q' });
    await service.start(c.id);
    handlers?.onCancel();
    expect(service.list()[0]?.active).toBe(false);
    expect(repository.find(c.id)?.running).toBe(false);
  });

  it('suspendAll fecha as inscrições mas mantém running; resume reinicia', async () => {
    const service = build(0.9);
    const c = service.create({ name: 'w', queue: 'q' });
    await service.start(c.id);
    await service.suspendAll();
    expect(closed).toBe(1);
    expect(service.list()[0]?.active).toBe(false);
    expect(repository.find(c.id)?.running).toBe(true);
    await service.resume();
    expect(subscribed).toBe(2);
    expect(service.list()[0]?.active).toBe(true);
  });

  it('exige fila para iniciar', async () => {
    const service = build(0.9);
    const c = service.create({ name: 'w' });
    await expect(service.start(c.id)).rejects.toThrow(/Connect/);
  });
});
