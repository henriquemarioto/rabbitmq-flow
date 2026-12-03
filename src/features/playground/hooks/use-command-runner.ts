'use client';

import { useCallback } from 'react';
import { useToast } from '@/ui';

export type RunCommand = <T>(command: () => Promise<T>, successMessage?: string) => Promise<T | null>;

/** Executa um comando contra a API: mostra toast de sucesso/erro e atualiza o canvas. */
export function useCommandRunner(refresh: () => Promise<void>): RunCommand {
  const notify = useToast();
  return useCallback<RunCommand>(
    async (command, successMessage) => {
      try {
        const result = await command();
        if (successMessage) notify(successMessage, 'ok');
        return result;
      } catch (error) {
        notify((error as Error).message, 'error');
        return null;
      } finally {
        void refresh();
      }
    },
    [notify, refresh],
  );
}
