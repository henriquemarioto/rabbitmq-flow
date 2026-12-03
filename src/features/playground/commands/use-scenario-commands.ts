'use client';

import { useCallback, useState } from 'react';
import { useI18n } from '@/i18n/react';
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
      const ok = await confirm({
        title: t('scenario.loadTitle', { title }),
        message: t('scenario.loadMessage'),
        confirmLabel: t('scenario.loadConfirm'),
        danger: true,
      });
      if (ok) await rebuild(() => api.scenarios.load(key), t('toast.scenarioLoaded'));
    },
    [confirm, rebuild, t],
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
