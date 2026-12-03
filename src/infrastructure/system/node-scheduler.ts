import type { Scheduler } from '@/application/ports';

export class NodeScheduler implements Scheduler {
  every(intervalMs: number, task: () => void) {
    const handle = setInterval(task, intervalMs);
    return () => clearInterval(handle);
  }

  after(delayMs: number, task: () => void) {
    const handle = setTimeout(task, Math.max(0, delayMs));
    return () => clearTimeout(handle);
  }
}
