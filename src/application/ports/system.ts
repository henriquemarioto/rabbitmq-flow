export type Cancel = () => void;

/** Abstração de timers (permite testes sem relógio real). */
export interface Scheduler {
  every(intervalMs: number, task: () => void): Cancel;
  after(delayMs: number, task: () => void): Cancel;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}
