'use client';

import { useCallback, useState } from 'react';
import type { Layout } from '@/domain/layout';
import { useI18n } from '@/i18n/react';
import { playgroundApi as api } from '../api/playground-api';
import { useDialogs } from '../components/dialogs/dialog-provider';
import type { CommandDeps } from './types';

interface ScenarioCommandDeps extends CommandDeps {
  clearGraph(): void;
  fitView(): void;
  /** Posições dos nós na tela agora (inclusive os que nunca foram arrastados). */
  snapshotLayout(): Layout;
}

/** Adicionar cenários prontos (sem apagar nada) e limpar o ambiente (destrutivo, com confirmação). */
export function useScenarioCommands({ run, clearGraph, fitView, snapshotLayout }: ScenarioCommandDeps) {
  const { confirm } = useDialogs();
  const { t } = useI18n();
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
      setBusy(true);
      // O servidor posiciona o cenário abaixo do layout salvo: grava antes onde cada nó está na tela.
      const add = async () => {
        await api.saveLayout(snapshotLayout()).catch(() => undefined);
        return api.scenarios.load(key);
      };
      await run(add, t('toast.scenarioAdded', { title }));
      setBusy(false);
      setTimeout(fitView, 300);
    },
    [run, snapshotLayout, fitView, t],
  );

  const resetAll = useCallback(async () => {
    const ok = await confirm({
      title: t('reset.title'),
      message: t('reset.message'),
      confirmLabel: t('reset.confirm'),
      requireText: t('reset.word'),
      danger: true,
    });
    if (ok) await rebuild(() => api.scenarios.reset(), t('toast.resetDone'));
  }, [confirm, rebuild, t]);

  return { busy, loadScenario, resetAll };
}
