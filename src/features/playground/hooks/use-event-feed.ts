'use client';

import { useCallback, useRef, useState } from 'react';
import type { AppEvent } from '@/shared/contracts';
import { playgroundApi } from '../api/playground-api';
import { usePolling } from './use-polling';

const POLL_MS = 1000;
const MAX_EVENTS = 500;

/** Busca incrementalmente os eventos do servidor; avisa sobre erros novos. */
export function useEventFeed(onError: (event: AppEvent) => void) {
  const [events, setEvents] = useState<AppEvent[]>([]);
  const lastId = useRef(0);

  const poll = useCallback(async () => {
    try {
      const page = await playgroundApi.events.after(lastId.current);
      if (page.last < lastId.current) lastId.current = 0; // servidor reiniciou
      const fresh = page.events;
      const newest = fresh.at(-1);
      if (!newest) return;
      lastId.current = newest.id;
      setEvents((current) => [...current, ...fresh].slice(-MAX_EVENTS));
      const lastError = fresh.findLast((event) => event.type === 'error');
      if (lastError) onError(lastError);
    } catch {
      /* offline: o indicador de conexão já mostra */
    }
  }, [onError]);

  usePolling(poll, POLL_MS);

  const clear = useCallback(() => {
    setEvents([]);
    playgroundApi.events.clear().catch(() => undefined);
  }, []);

  return { events, clear };
}
