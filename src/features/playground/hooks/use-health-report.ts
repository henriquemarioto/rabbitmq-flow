'use client';

import { useCallback, useEffect, useState } from 'react';
import type { HealthReport } from '@/shared/contracts';
import { playgroundApi } from '../api/playground-api';

export type HealthState = { status: 'loading' } | { status: 'done'; report: HealthReport } | { status: 'error'; message: string };

/** Relatório de saúde: carregado ao abrir o painel e sob demanda (sem polling: cada leitura vai aos nós). */
export function useHealthReport() {
  const [state, setState] = useState<HealthState>({ status: 'loading' });
  // Cada "Atualizar" incrementa o contador e o efeito busca de novo.
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    playgroundApi
      .health()
      .then((report) => !cancelled && setState({ status: 'done', report }))
      .catch((error: Error) => !cancelled && setState({ status: 'error', message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [round]);

  const refresh = useCallback(() => {
    setState({ status: 'loading' });
    setRound((n) => n + 1);
  }, []);

  return { state, refresh };
}
