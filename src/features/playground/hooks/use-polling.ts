'use client';

import { useEffect, useRef } from 'react';

/** Executa `task` imediatamente e a cada `intervalMs`, sem sobrepor execuções. */
export function usePolling(task: () => Promise<void>, intervalMs: number): void {
  const latest = useRef(task);
  useEffect(() => {
    latest.current = task;
  }, [task]);

  useEffect(() => {
    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        await latest.current();
      } finally {
        running = false;
      }
    };
    void tick();
    const handle = setInterval(tick, intervalMs);
    return () => clearInterval(handle);
  }, [intervalMs]);
}
