'use client';

import { useCallback } from 'react';
import { useI18n } from '@/i18n/react';
import { useToast } from '@/ui';
import { playgroundApi as api } from '../api/playground-api';
import { useDialogs } from '../components/dialogs/dialog-provider';
import type { CommandDeps } from './types';

const count = (value: unknown) => (Array.isArray(value) ? value.length : 0);

/** Importar um arquivo exportado: mostra o que será criado, confirma e envia (o servidor valida tudo de novo). */
export function useImportCommand({ run, topology }: CommandDeps) {
  const { confirm } = useDialogs();
  const { t } = useI18n();
  const notify = useToast();

  return useCallback(
    async (file: File) => {
      let snapshot: Record<string, unknown>;
      try {
        snapshot = JSON.parse(await file.text()) as Record<string, unknown>;
      } catch {
        notify(t('import.unreadable'), 'error');
        return;
      }
      const totals = {
        exchanges: count(snapshot.exchanges),
        queues: count(snapshot.queues),
        bindings: count(snapshot.bindings),
        producers: count(snapshot.producers),
        consumers: count(snapshot.consumers),
      };
      const ok = await confirm({
        title: t('import.confirmTitle', { file: file.name }),
        message: t('import.confirmMessage', { ...totals, vhost: topology?.settings.vhost ?? '/' }),
        confirmLabel: t('import.confirm'),
      });
      if (!ok) return;
      const result = await run(() => api.importTopology(snapshot));
      if (result) notify(t('import.done', { exchanges: result.exchanges, queues: result.queues, bindings: result.bindings }), 'ok');
    },
    [confirm, notify, run, t, topology],
  );
}
