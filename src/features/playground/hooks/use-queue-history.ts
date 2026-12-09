'use client';

import { useCallback, useState } from 'react';
import type { QueueHistoryView } from '@/shared/contracts';
import { playgroundApi } from '../api/playground-api';
import { usePolling } from './use-polling';

/** Mesmo intervalo da amostragem no servidor: buscar mais rápido não traria pontos novos. */
const HISTORY_REFRESH_MS = 10_000;

/** Histórico da fila enquanto o inspector dela está aberto. Remonte com `key` ao trocar de fila. */
export function useQueueHistory(queue: string): QueueHistoryView | null {
  const [view, setView] = useState<QueueHistoryView | null>(null);
  const load = useCallback(async () => {
    try {
      setView(await playgroundApi.queues.history(queue));
    } catch {
      // Falha pontual (ex.: troca de conexão): mantém o último histórico e tenta no próximo ciclo.
    }
  }, [queue]);
  usePolling(load, HISTORY_REFRESH_MS);
  return view;
}
