'use client';

import { useCallback, useState } from 'react';
import { playgroundApi as api } from '../api/playground-api';
import { useDialogs } from '../components/dialogs/dialog-provider';
import type { CommandDeps } from './types';

interface ScenarioCommandDeps extends CommandDeps {
  clearGraph(): void;
  fitView(): void;
}

/** Carregar cenários prontos e limpar o ambiente (operações destrutivas, com confirmação). */
export function useScenarioCommands({ run, clearGraph, fitView }: ScenarioCommandDeps) {
  const { confirm } = useDialogs();
  const [busy, setBusy] = useState(false);

  const rebuild = useCallback(
    async (command: () => Promise<unknown>, successMessage: string) => {
      setBusy(true);
      clearGraph();
      await run(command, successMessage);
      setBusy(false);
      setTimeout(fitView, 300);
    },
    [run, clearGraph, fitView],
  );

  const loadScenario = useCallback(
    async (key: string, title: string) => {
      const ok = await confirm({
        title: `Carregar "${title}"?`,
        message:
          'Isso apaga as filas e exchanges criadas por este dashboard e todos os producers/consumers simulados. ' +
          'Recursos que não foram criados aqui não são tocados.',
        confirmLabel: 'Carregar cenário',
        danger: true,
      });
      if (ok) await rebuild(() => api.scenarios.load(key), 'Cenário carregado');
    },
    [confirm, rebuild],
  );

  const resetAll = useCallback(async () => {
    const ok = await confirm({
      title: 'Limpar o que foi criado aqui?',
      message:
        'Apaga as filas e exchanges criadas por este dashboard (com as mensagens delas) e todos os producers/consumers simulados. ' +
        'Recursos que não foram criados aqui não são tocados.',
      confirmLabel: 'Limpar',
      requireText: 'limpar',
      danger: true,
    });
    if (ok) await rebuild(() => api.scenarios.reset(), 'Recursos do dashboard removidos');
  }, [confirm, rebuild]);

  return { busy, loadScenario, resetAll };
}
