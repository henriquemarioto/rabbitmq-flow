import type { AppEvent, NewEvent } from '@/domain/events/app-event';

export interface EventLog {
  record(event: NewEvent): AppEvent;
  after(id: number): AppEvent[];
  lastId(): number;
  clear(): void;
}
