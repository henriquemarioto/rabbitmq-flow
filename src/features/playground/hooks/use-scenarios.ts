'use client';

import { useEffect, useState } from 'react';
import type { ScenarioSummary } from '@/shared/contracts';
import { playgroundApi } from '../api/playground-api';

/** Catálogo de cenários prontos (estático: carregado uma vez). */
export function useScenarios(): ScenarioSummary[] {
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  useEffect(() => {
    let cancelled = false;
    playgroundApi.scenarios
      .list()
      .then((list) => !cancelled && setScenarios(list))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return scenarios;
}
