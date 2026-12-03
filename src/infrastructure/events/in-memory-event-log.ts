import type { EventLog } from '@/application/ports';
import type { AppEvent, NewEvent } from '@/domain/events/app-event';

/** Buffer circular de eventos em memória. */
export class InMemoryEventLog implements EventLog {
  private sequence = 0;
  private buffer: AppEvent[] = [];

  constructor(private readonly capacity = 500) {}

  record(event: NewEvent): AppEvent {
    const stored: AppEvent = { ...event, id: ++this.sequence, ts: Date.now() };
    this.buffer.push(stored);
    if (this.buffer.length > this.capacity) this.buffer.shift();
    return stored;
  }

  after(id: number): AppEvent[] {
    return this.buffer.filter((event) => event.id > id);
  }

  lastId(): number {
    return this.sequence;
  }

  clear(): void {
    this.buffer = [];
  }
}
